import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, ChevronRight } from 'lucide-react';
import { Device, Mode } from '../../types';

interface ChecklistItem {
  id: string;
  label: string;
  detail: string;
  done: boolean;
  action: string;
  route: string;
}

interface Props {
  devices: Device[];
  modes: Mode[];
  peopleCount: number;
  adguardConnected: boolean;
  hasActivity: boolean;
}

export function OnboardingChecklist({ devices, modes, peopleCount, adguardConnected, hasActivity }: Props) {
  const navigate = useNavigate();

  const items: ChecklistItem[] = [
    {
      id: 'people',
      label: 'Add your family members',
      detail: 'Add parents, children, and their age ranges so rules apply correctly.',
      done: peopleCount > 0,
      action: 'Add people →',
      route: '/family',
    },
    {
      id: 'device',
      label: 'Add your first device',
      detail: 'Add a phone, tablet, or computer to start filtering DNS traffic.',
      done: devices.length > 0,
      action: 'Add device →',
      route: '/devices',
    },
    {
      id: 'dns',
      label: 'Configure DNS on a device or router',
      detail: 'Point your router or device to ShepherdDNS to start protecting it.',
      done: adguardConnected && hasActivity,
      action: 'Router setup guide →',
      route: '/router-setup',
    },
    {
      id: 'activity',
      label: 'See your first DNS activity',
      detail: 'Once DNS is configured, requests will appear in the Activity Log.',
      done: hasActivity,
      action: 'View activity →',
      route: '/activity',
    },
    {
      id: 'bedtime',
      label: 'Enable Bedtime Mode',
      detail: 'Set a nightly schedule to pause entertainment on child devices.',
      done: modes.some(m => m.mode_type === 'bedtime' && m.enabled),
      action: 'Configure Bedtime Mode →',
      route: '/schedules',
    },
    {
      id: 'rules',
      label: 'Review your family rules',
      detail: 'Check the Rules Matrix to confirm services are blocked or allowed correctly.',
      done: false, // Always show — parents should review
      action: 'Open Rules Matrix →',
      route: '/rules',
    },
  ];

  const doneCount = items.filter(i => i.done).length;
  const allDone = doneCount === items.length;

  if (allDone) return null;

  return (
    <div className="bg-white border border-surface-border rounded-card p-5 mb-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-bold text-content-primary">Getting started</h2>
          <p className="text-xs text-content-muted mt-0.5">
            {doneCount} of {items.length} steps complete
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-32 h-2 bg-surface-bg rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-blue rounded-full transition-all duration-500"
              style={{ width: `${(doneCount / items.length) * 100}%` }}
            />
          </div>
          <span className="text-xs font-bold text-brand-blue">{Math.round((doneCount / items.length) * 100)}%</span>
        </div>
      </div>

      {/* Items */}
      <div className="space-y-1">
        {items.map((item) => (
          <div
            key={item.id}
            onClick={() => !item.done && navigate(item.route)}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${
              item.done
                ? 'opacity-50 cursor-default'
                : 'cursor-pointer hover:bg-brand-blue-pale group'
            }`}
          >
            <div className="flex-shrink-0">
              {item.done ? (
                <CheckCircle2 size={18} className="text-status-allowed" />
              ) : (
                <Circle size={18} className="text-content-muted group-hover:text-brand-blue transition-colors" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className={`text-sm font-semibold ${item.done ? 'line-through text-content-muted' : 'text-content-primary'}`}>
                {item.label}
              </div>
              {!item.done && (
                <div className="text-xs text-content-muted mt-0.5">{item.detail}</div>
              )}
            </div>
            {!item.done && (
              <div className="flex items-center gap-1 text-xs text-brand-blue font-semibold flex-shrink-0 group-hover:gap-2 transition-all">
                {item.action}
                <ChevronRight size={13} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
