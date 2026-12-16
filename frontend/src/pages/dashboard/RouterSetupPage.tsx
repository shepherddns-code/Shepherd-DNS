import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Copy, Check } from 'lucide-react';
import { useAdGuardStatus, useDnsConfig } from '../../hooks/useApi';
import { api } from '../../lib/api';
import { Card, StatusPill } from '../../components/ui';
import clsx from 'clsx';

const ROUTERS = [
  'Google Nest WiFi', 'Eero', 'Netgear Orbi', 'TP-Link',
  'Xfinity', 'AT&T', 'Spectrum', 'ASUS', 'Linksys', 'Other',
];

// Instructions keyed by router brand
const INSTRUCTIONS: Record<string, { steps: string[]; note?: string }> = {
  'Google Nest WiFi': {
    steps: [
      'Open the Google Home app on your phone.',
      'Tap Wi-Fi → then your network name.',
      'Tap the gear icon → Advanced networking.',
      'Tap DNS.',
      'Select Custom.',
      'Enter your ShepherdDNS primary DNS address in the first field.',
      'Enter your secondary DNS address in the second field.',
      'Tap Save.',
      'Restart your devices or reconnect to Wi-Fi.',
      'Return to ShepherdDNS and click "Test connection" below.',
    ],
    note: 'Google Nest WiFi applies DNS settings to all devices on the network automatically.',
  },
  'Eero': {
    steps: [
      'Open the Eero app.',
      'Tap the menu (three lines) → Network settings.',
      'Tap DNS.',
      'Tap Customized DNS.',
      'Enter your ShepherdDNS primary DNS in the first field.',
      'Enter your secondary DNS in the second field.',
      'Tap Save.',
      'All devices on your Eero network will use ShepherdDNS.',
    ],
    note: 'Eero Pro and Eero 6 models support DNS customization. Older Eero models may require a firmware update.',
  },
  'Netgear Orbi': {
    steps: [
      'Open a browser and go to orbilogin.com (or 192.168.1.1).',
      'Log in with your admin credentials.',
      'Go to Advanced → Setup → Internet Setup.',
      'Scroll to Domain Name Server (DNS) Address.',
      'Change "Get automatically from ISP" to Manual.',
      'Enter your ShepherdDNS primary DNS in the first field.',
      'Enter your secondary DNS in the second field.',
      'Click Apply.',
      'Restart your router if prompted.',
    ],
  },
  'TP-Link': {
    steps: [
      'Open a browser and go to tplinkwifi.net (or 192.168.0.1).',
      'Log in with your admin credentials.',
      'Go to Advanced → Network → Internet.',
      'Scroll to DNS settings.',
      'Select "Use the following DNS addresses".',
      'Enter your ShepherdDNS primary DNS in the Primary DNS field.',
      'Enter your secondary DNS in the Secondary DNS field.',
      'Click Save.',
    ],
  },
  'ASUS': {
    steps: [
      'Open a browser and go to router.asus.com (or 192.168.1.1).',
      'Log in with your admin credentials.',
      'Go to WAN → Internet Connection.',
      'Scroll to WAN DNS Setting.',
      'Set DNS Server 1 to your ShepherdDNS primary DNS.',
      'Set DNS Server 2 to your secondary DNS.',
      'Click Apply.',
    ],
  },
  'Xfinity': {
    steps: [
      'Log in to the Xfinity app or xfinity.com.',
      'Go to Internet → My Network → Advanced Settings → DNS.',
      'Switch from Automatic to Custom.',
      'Enter your ShepherdDNS primary DNS.',
      'Enter your secondary DNS.',
      'Save and restart if prompted.',
      'Note: Xfinity routers in Bridge Mode will need DNS configured on your own router instead.',
    ],
    note: 'If you have an Xfinity-provided router, you may have limited DNS control. Using your own router behind it gives more control.',
  },
  'AT&T': {
    steps: [
      'Open a browser and go to your gateway address (usually 192.168.1.254).',
      'Log in with your admin credentials (found on the router label).',
      'Go to Home Network → Subnets & DHCP.',
      'Update the Primary DNS and Secondary DNS fields.',
      'Enter your ShepherdDNS DNS addresses.',
      'Click Save.',
    ],
    note: 'AT&T gateways vary by model. If you don\'t see DNS settings, try Settings → Advanced → IP Addressing.',
  },
  'Other': {
    steps: [
      'Open your router\'s admin panel (usually 192.168.1.1 or 192.168.0.1 in a browser).',
      'Log in with your admin credentials.',
      'Look for WAN settings, Internet settings, or DNS settings.',
      'Find the Primary DNS and Secondary DNS fields.',
      'Enter your ShepherdDNS DNS addresses.',
      'Save and restart your router.',
      'Reconnect your devices.',
    ],
    note: 'Every router is different. Search for "[your router model] custom DNS settings" if you can\'t find it.',
  },
};

// Fill in all routers that don't have specific instructions
for (const r of ROUTERS) {
  if (!INSTRUCTIONS[r]) INSTRUCTIONS[r] = INSTRUCTIONS['Other'];
}

export function RouterSetupPage() {
  const navigate = useNavigate();
  const { data: adguardStatus } = useAdGuardStatus();
  const { data: dnsConfig } = useDnsConfig();
  const [selectedRouter, setSelectedRouter] = useState('Google Nest WiFi');
  const [copied, setCopied] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<'idle' | 'testing' | 'success' | 'no_activity' | 'fail'>('idle');
  const [testMessage, setTestMessage] = useState('');

  // Prefer this family's saved DNS config, then live AdGuard addresses, then a placeholder
  const configuredDns = dnsConfig?.primary_dns && dnsConfig.primary_dns !== 'Not configured' ? dnsConfig.primary_dns : null;
  const primaryDns = configuredDns ?? adguardStatus?.dns_addresses?.[0] ?? '1.2.3.4 (your DNS address)';
  const secondaryDns = configuredDns
    ? (dnsConfig?.secondary_dns ?? configuredDns)
    : (adguardStatus?.dns_addresses?.[1] ?? primaryDns);
  const dohUrl = dnsConfig?.doh_url ?? '';
  const dotHostname = dnsConfig?.dot_hostname ?? '';

  function copyText(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  }

  async function testConnection() {
    setTestResult('testing');
    setTestMessage('');
    try {
      const res = await api.adguard.testConnection();
      const result = res.data?.data;
      if (result?.connected && result?.has_activity) {
        setTestResult('success');
      } else if (result?.connected) {
        setTestResult('no_activity');
      } else {
        setTestResult('fail');
      }
      setTestMessage(result?.message ?? '');
    } catch (err: any) {
      const result = err.response?.data?.data;
      setTestResult('fail');
      setTestMessage(result?.message ?? 'Connection test failed. Check your network and try again.');
    }
  }

  const instructions = INSTRUCTIONS[selectedRouter] ?? INSTRUCTIONS['Other'];

  return (
    <div className="p-6 max-w-3xl">
      <button onClick={() => navigate('/settings')} className="flex items-center gap-1.5 text-sm text-content-muted hover:text-brand-blue transition-colors mb-5">
        <ArrowLeft size={14} /> Back to Settings
      </button>

      <div className="mb-6">
        <h1 className="text-xl font-bold mb-1">Router Setup</h1>
        <p className="text-sm text-content-muted">
          Configure your router to use ShepherdDNS. This protects every device on your home network automatically.
        </p>
      </div>

      {/* DNS Addresses */}
      <Card className="mb-5">
        <div className="text-sm font-bold mb-3">Your ShepherdDNS Addresses</div>
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'Primary DNS', value: primaryDns, key: 'primary' },
            { label: 'Secondary DNS', value: secondaryDns, key: 'secondary' },
            ...(dohUrl ? [{ label: 'DNS-over-HTTPS (DoH)', value: dohUrl, key: 'doh' }] : []),
            ...(dotHostname ? [{ label: 'DNS-over-TLS (DoT) hostname', value: dotHostname, key: 'dot' }] : []),
          ].map(({ label, value, key }) => (
            <div key={key}>
              <div className="text-xs font-bold text-content-muted uppercase tracking-wide mb-1">{label}</div>
              <div className="flex items-center gap-2">
                <code className="flex-1 bg-surface-bg border border-surface-border rounded-lg px-3 py-2 text-sm font-mono truncate">
                  {value}
                </code>
                <button onClick={() => copyText(value, key)} className="btn-secondary text-xs py-1.5 px-2 flex items-center gap-1 flex-shrink-0">
                  {copied === key ? <><Check size={11} className="text-status-allowed" /> Copied</> : <><Copy size={11} /> Copy</>}
                </button>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-content-muted mt-3">
          The DNS-over-HTTPS URL works on phones and laptops from any network. Primary and Secondary DNS work only for devices on your home network.
        </p>
      </Card>

      {/* Router selector */}
      <div className="mb-5">
        <div className="text-sm font-bold mb-3">Select your router</div>
        <div className="flex flex-wrap gap-2">
          {ROUTERS.map(router => (
            <button
              key={router}
              onClick={() => setSelectedRouter(router)}
              className={clsx(
                'px-3 py-1.5 rounded-lg border-2 text-sm font-semibold transition-all',
                selectedRouter === router
                  ? 'border-brand-blue bg-brand-blue-pale text-brand-blue'
                  : 'border-surface-border text-content-muted hover:border-brand-blue/40'
              )}
            >
              {router}
            </button>
          ))}
        </div>
      </div>

      {/* Step-by-step instructions */}
      <Card className="mb-5">
        <div className="text-sm font-bold mb-4">{selectedRouter} — Step-by-step</div>
        <ol className="space-y-3">
          {instructions.steps.map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-brand-blue text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span className="text-sm text-content-secondary leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>
        {instructions.note && (
          <div className="mt-4 bg-amber-50 border border-brand-gold rounded-lg p-3 text-xs text-amber-800">
            <strong>Note:</strong> {instructions.note}
          </div>
        )}
      </Card>

      {/* Test connection */}
      <Card>
        <div className="text-sm font-bold mb-2">Test your connection</div>
        <p className="text-sm text-content-secondary mb-4">
          After saving your router settings, click below to verify ShepherdDNS is working.
        </p>
        <div className="flex items-center gap-3">
          <button
            onClick={testConnection}
            disabled={testResult === 'testing'}
            className="btn-primary flex items-center gap-2"
          >
            {testResult === 'testing' ? 'Testing…' : 'Test Connection'}
          </button>
          {testResult === 'success' && (
            <StatusPill variant="allowed">✓ Connected — ShepherdDNS is active</StatusPill>
          )}
          {testResult === 'no_activity' && (
            <StatusPill variant="scheduled">⏳ AdGuard is running — no DNS queries in the last 10 minutes</StatusPill>
          )}
          {testResult === 'fail' && (
            <StatusPill variant="blocked">✗ Not connected — check DNS settings</StatusPill>
          )}
        </div>
        {testMessage && (
          <p className="text-xs text-content-muted mt-3">{testMessage}</p>
        )}
      </Card>

      {/* Limitations notice */}
      <div className="mt-5 bg-surface-bg border border-surface-border rounded-lg p-4 text-xs text-content-secondary">
        <strong className="text-content-primary">What whole-home DNS can and cannot do:</strong>
        {' '}Whole-home DNS filtering protects all devices on your network.
        However, devices using mobile data, VPNs, or iCloud Private Relay may bypass it.
        For stronger per-device protection, set up{' '}
        <button onClick={() => navigate('/devices')} className="text-brand-blue hover:underline font-semibold">
          per-device DNS profiles
        </button>{' '}
        in addition to router-level filtering.
      </div>
    </div>
  );
}
