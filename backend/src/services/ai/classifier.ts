import OpenAI from 'openai';
import { logger } from '../../lib/logger.js';
import { AiServiceClassification, AiDeviceDetection, RiskTag, Policy } from '../../types/index.js';
import { validateClassification, validateDeviceDetection } from '../../lib/ai-validation.js';

/**
 * AiClassificationService
 *
 * Uses the Groq API (OpenAI-compatible) to:
 *   1. Classify unknown domain clusters into known services
 *   2. Detect device types from DNS fingerprints
 *   3. Generate age-aware policy recommendations
 *
 * AI is NEVER called live during DNS resolution.
 * It runs in the background after log ingestion.
 */
export class AiClassificationService {
  private client: OpenAI;
  private model: string;

  constructor() {
    const apiKey = process.env.GROQ_API_KEY;
    const baseURL = process.env.GROQ_BASE_URL ?? 'https://api.groq.com/openai/v1';
    if (!apiKey) throw new Error('GROQ_API_KEY is not set');
    this.client = new OpenAI({ apiKey, baseURL });
    this.model = process.env.GROQ_MODEL ?? 'openai/gpt-oss-120b';
  }

  // ── Service Classification ─────────────────────────────────

  async classifyDomainCluster(params: {
    domains: string[];
    root_domain: string;
    device_type_hint?: string;
  }): Promise<AiServiceClassification> {
    const prompt = buildClassificationPrompt(params);

    const response = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content: CLASSIFICATION_SYSTEM_PROMPT,
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    const raw = response.choices[0]?.message?.content;
    if (!raw) throw new Error('AI provider returned empty response');

    const parsed = parseJsonResponse(raw);
    return validateClassification(parsed);
  }

  // ── Device Detection ──────────────────────────────────────

  async detectDeviceType(params: {
    domains: string[];
    client_id: string;
  }): Promise<AiDeviceDetection> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content: DEVICE_DETECTION_SYSTEM_PROMPT,
        },
        {
          role: 'user',
          content: `Analyze these DNS domains from client "${params.client_id}" and identify the device type:\n\n${params.domains.slice(0, 50).join('\n')}`,
        },
      ],
    });

    const raw = response.choices[0]?.message?.content;
    if (!raw) throw new Error('AI provider returned empty response');

    const parsed = parseJsonResponse(raw);
    return validateDeviceDetection(parsed);
  }

  // ── Policy Recommendations ─────────────────────────────────

  async recommendPolicies(params: {
    service_name: string;
    category: string;
    maturity_level: number;
    risks: RiskTag[];
    current_usage: { profile_name: string; request_count: number; time_of_day: string }[];
  }): Promise<{ profile_name: string; suggested_policy: Policy; reason: string }[]> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: RECOMMENDATION_SYSTEM_PROMPT,
        },
        {
          role: 'user',
          content: JSON.stringify(params),
        },
      ],
    });

    const raw = response.choices[0]?.message?.content;
    if (!raw) throw new Error('AI provider returned empty response');

    const parsed = parseJsonResponse(raw);
    return parsed.recommendations ?? [];
  }
}

// ── JSON parsing ───────────────────────────────────────────────

/**
 * Parse JSON from a model reply. Models may wrap JSON in markdown code
 * fences or add text around it, so strip fences and fall back to the
 * first complete JSON object or array before giving up.
 */
function parseJsonResponse(raw: string): any {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const text = (fenced ? fenced[1] : raw).trim();

  try {
    return JSON.parse(text);
  } catch {
    const start = text.search(/[{[]/);
    if (start !== -1) {
      const open = text[start];
      const close = open === '{' ? '}' : ']';
      const end = text.lastIndexOf(close);
      if (end > start) {
        return JSON.parse(text.slice(start, end + 1));
      }
    }
    throw new Error('AI provider returned invalid JSON');
  }
}

// ── Prompts ────────────────────────────────────────────────────

const CLASSIFICATION_SYSTEM_PROMPT = `You are a DNS traffic analysis expert for a family internet safety platform called ShepherdDNS.

Your job is to identify internet services and apps based on DNS domain clusters observed on a home network.

You must respond with ONLY a valid JSON object matching this exact schema:
{
  "service_name": string,          // Human-friendly name e.g. "Roblox", "YouTube", "Unknown Tracker"
  "service_type": string,          // Primary category: "gaming", "streaming", "social_media", "education", "advertising", "analytics", "malware", "vpn", "adult", "other"
  "domain_patterns": string[],     // Wildcard patterns e.g. ["*.roblox.com", "*.rbxcdn.com"]
  "maturity_level": number,        // 0=essential/safe, 1=everyone, 2=kids, 3=teen, 4=mature, 5=adult/explicit
  "content_categories": string[],  // e.g. ["gaming", "user_generated_content", "social"]
  "risks": string[],               // From: adult, violence, mature_content, gambling, social_media, chat, user_generated_content, video, streaming, gaming, addictive_design, shopping, education, school, music, malware, phishing, proxy, vpn, anonymizer, unknown
  "confidence": number,            // 0.0 to 1.0
  "review_required": boolean,      // true if confidence < 0.95 or maturity >= 4
  "recommended_policy_by_profile": [
    {
      "profile_name": string,      // "Parent", "Teen", "Younger Child", "Family Room TV", "Guest"
      "suggested_policy": string,  // "allow", "block", "schedule_only", "ask_parent", "log_only"
      "reason": string             // Plain English reason for parents, 1-2 sentences
    }
  ],
  "reasoning_summary": string      // 1-2 sentence summary of your analysis
}

Maturity level guide:
- 0: Device updates, security, school auth
- 1: Weather, maps, family-safe informational
- 2: Disney+, PBS Kids, educational apps
- 3: Roblox, Minecraft, general gaming
- 4: TikTok, Discord, Reddit, unrestricted YouTube, mature games, streaming without parental controls
- 5: Adult content, pornography, gambling, VPN/proxy bypass, malware, phishing

Be conservative. If unsure, rate higher. Never rate malware or adult content below 5.`;

const DEVICE_DETECTION_SYSTEM_PROMPT = `You are a network device fingerprinting expert for a family internet safety platform.

Identify the device type based on DNS query patterns. Respond with ONLY valid JSON:
{
  "device_type_guess": string,     // "iphone", "ipad", "android_phone", "android_tablet", "windows_pc", "mac", "chromebook", "smart_tv", "roku", "xbox", "playstation", "nintendo_switch", "router", "other"
  "confidence": number,            // 0.0 to 1.0
  "evidence": string[],            // Key DNS clues that led to this conclusion (max 5 items)
  "suggested_assignment": string,  // "Child", "Teen", "Parent", "Family Room", "Guest", "Unknown"
  "review_required": boolean       // Always true — parents must confirm
}

Device fingerprint clues:
- Apple (iCloud, mzstatic.com, apple.com, itunes) → iPhone or iPad
- Google Play, googleapis.com, gvt1.com → Android
- xboxlive.com, xbox.com → Xbox
- playstation.net, sony → PlayStation
- nintendo.net → Nintendo Switch
- roku.com → Roku
- samsungcloud.com, lgtvcommon.com → Smart TV
- windows update, microsoftstore → Windows PC
- chromebook, gstatic.com only → Chromebook`;

const RECOMMENDATION_SYSTEM_PROMPT = `You are a parental control advisor for ShepherdDNS, a family internet safety platform.

Given a service and its current usage patterns, recommend policies for each family profile.
Use calm, non-judgmental language. Focus on practical, age-appropriate boundaries.

Respond with ONLY valid JSON:
{
  "recommendations": [
    {
      "profile_name": string,
      "suggested_policy": "allow" | "block" | "schedule_only" | "ask_parent" | "log_only",
      "reason": string
    }
  ]
}`;

function buildClassificationPrompt(params: {
  domains: string[];
  root_domain: string;
  device_type_hint?: string;
}): string {
  const lines = [
    `Root domain: ${params.root_domain}`,
    `Device type hint: ${params.device_type_hint ?? 'unknown'}`,
    '',
    'DNS domains observed:',
    ...params.domains.slice(0, 30).map(d => `  - ${d}`),
  ];
  return lines.join('\n');
}

// Singleton
let _service: AiClassificationService | null = null;
export function getAiClassificationService(): AiClassificationService {
  if (!_service) _service = new AiClassificationService();
  return _service;
}
