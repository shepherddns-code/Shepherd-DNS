# ShepherdDNS

**Wise internet boundaries for every device in your home.**

A family-first DNS filtering and parental control platform that gives parents
a friendly dashboard on top of AdGuard Home.

---

## ➜ New here? Read [INSTALL.md](./INSTALL.md) — it has everything.

---

## What ShepherdDNS does

- **Block or allow internet services by DNS** — YouTube, Roblox, TikTok, Netflix,
  Discord, adult sites, gambling, malware, VPN bypasses
- **Per-person rules** — each child gets rules matching their age range
- **Per-device rules** — override any rule for a specific phone, tablet, or console
- **Schedules** — Bedtime Mode, School Mode, Family Time Mode, Reward Mode
  (with countdown timer and auto-expiry)
- **AI service identification** — unknown services are classified automatically
  and sent to the parent review queue
- **Activity log** — every DNS request shown in plain English
  ("Roblox blocked — School Mode active")
- **Router setup guide** — step-by-step for 10 router brands
- **Password reset and email verification** — full auth flow included
- **Mobile-responsive** — collapsible sidebar, works on phones

## What DNS can and cannot do

**Can block/allow:** YouTube, Roblox, TikTok, Netflix, Disney+, Discord,
Reddit, Twitch, Steam, Xbox, PlayStation, adult content, gambling, malware,
phishing, VPN/proxy bypass services.

**Cannot control:** Specific videos inside YouTube, specific titles inside
Netflix, private messages or in-app chats, encrypted page content,
iCloud Private Relay traffic, traffic routed through a VPN.

For title-level filtering inside streaming apps, use each app's own
parental controls as an additional layer.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, TanStack Query, Zustand |
| Backend | Node.js 22+, TypeScript, Fastify, Zod |
| Database | Supabase Postgres + Row Level Security |
| Auth | Supabase Auth (email + password reset + email verify) |
| DNS Engine | AdGuard Home (Docker) |
| AI | Groq (OpenAI-compatible) — `openai/gpt-oss-120b` |
| Tests | Vitest — 79 tests, 6 test files |

## Cost to run

| Service | Platform | Monthly cost |
|---|---|---|
| Backend API | Railway free tier | $0 |
| Frontend | Netlify free tier | $0 |
| Database + Auth | Supabase free tier | $0 |
| DNS Engine | Railway service or $6 VPS | $0–$6 |
| AI (Groq free plan) | Groq free tier | $0 |

**Total: $0/month** to start. Upgrade when you have paying families.

## Pages in the dashboard

| Page | What it does |
|---|---|
| Overview | Protection status, stats, mode toggles, onboarding checklist |
| Family | Add/edit people with age ranges and profiles |
| Devices | Full device list, DNS setup instructions, health check |
| Device Detail | Per-device activity, rule overrides, DNS setup, health |
| Rooms | Shared spaces (Family Room TV, Kids Room, etc.) |
| Rules Matrix | Click-to-edit service × profile/device grid |
| Profiles | Edit max maturity level and default policy per profile |
| Schedules | Bedtime, School, Family Time, Reward Mode with timer |
| Services | 40+ services with maturity levels and risk tags |
| Activity Log | Real-time filterable DNS query log |
| AI Review Queue | Approve/reject AI-identified unknown services |
| Reports | Weekly summary with charts |
| Router Setup | Step-by-step guide for 10 router brands |
| Settings | DNS config, log retention, AI settings, privacy |

## File layout

```
shepherddns/
├── README.md                     This file
├── INSTALL.md                    Full installation guide — start here
├── setup.sh                      One-command local setup script
│
├── backend/                      Node.js + Fastify API
│   ├── src/
│   │   ├── index.ts              Server entry point
│   │   ├── routes/               API endpoints (auth, tenant, devices, rules…)
│   │   ├── services/adguard/     AdGuard client, log ingestion, rule sync, health
│   │   ├── services/ai/          Groq classifier + background worker
│   │   ├── services/rules/       Recommendation engine
│   │   ├── services/scheduler/   Cron jobs (30s log pull, 5m AI, 5m sync)
│   │   ├── middleware/auth.ts    JWT + tenant isolation
│   │   ├── lib/                  Supabase, logger, audit log
│   │   ├── types/index.ts        All shared types
│   │   └── tests/                79 unit + integration tests
│   ├── Dockerfile                Production container
│   ├── railway.toml              Railway deployment config
│   └── .env.example              Every required environment variable
│
├── frontend/                     React 18 + Vite dashboard
│   ├── src/
│   │   ├── main.tsx              React entry + router
│   │   ├── pages/auth/           Login, Register, Forgot/Reset Password, Verify Email
│   │   ├── pages/dashboard/      14 dashboard pages
│   │   ├── components/layout/    Mobile-responsive sidebar
│   │   ├── components/ui/        Cards, modals, toasts, checklist, sync status
│   │   ├── hooks/useApi.ts       All data fetching hooks (TanStack Query)
│   │   ├── lib/api.ts            Typed axios client
│   │   └── stores/               Auth + toast (Zustand)
│   ├── netlify.toml              Netlify SPA routing config
│   └── .env.example              Frontend environment variables
│
├── docs/
│   ├── schema.sql                18-table database schema
│   ├── rls.sql                   Row Level Security on every table
│   ├── seed.sql                  40+ global services with domain patterns
│   ├── migrations/               Versioned schema changes
│   └── deployment.md             Extra deployment notes
│
└── infra/
    ├── docker-compose.yml        Local dev (AdGuard Home)
    ├── docker-compose.prod.yml   Production VPS (backend + AdGuard + Caddy)
    ├── adguard/AdGuardHome.yaml  Pre-configured AdGuard defaults
    └── caddy/Caddyfile           HTTPS reverse proxy
```

---

*For full setup instructions, see [INSTALL.md](./INSTALL.md)*
