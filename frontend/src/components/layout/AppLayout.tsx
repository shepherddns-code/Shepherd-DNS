import { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../stores/auth';
import { useReviewQueue } from '../../hooks/useApi';
import { useTokenRefresh } from '../../hooks/useTokenRefresh';
import { api } from '../../lib/api';
import {
  Home, Users, Monitor, Building2, Grid3x3, Clock, Globe,
  FileText, Search, BarChart2, Settings, LogOut, Shield, Menu, X,
  type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';

interface NavItem { to: string; icon: LucideIcon; label: string; badge?: boolean; }
interface NavGroup { section: string; items: NavItem[]; }

const NAV: NavGroup[] = [
  { section: 'Dashboard', items: [
    { to: '/',         icon: Home,      label: 'Overview' },
    { to: '/activity', icon: FileText,  label: 'Activity Log' },
    { to: '/reports',  icon: BarChart2, label: 'Reports' },
  ]},
  { section: 'Family', items: [
    { to: '/family',  icon: Users,     label: 'People' },
    { to: '/devices', icon: Monitor,   label: 'Devices' },
    { to: '/rooms',   icon: Building2, label: 'Rooms' },
  ]},
  { section: 'Controls', items: [
    { to: '/rules',     icon: Grid3x3, label: 'Rules Matrix' },
    { to: '/schedules', icon: Clock,   label: 'Schedules' },
    { to: '/services',  icon: Globe,   label: 'Services' },
    { to: '/profiles',  icon: Users,   label: 'Profiles' },
  ]},
  { section: 'AI & Review', items: [
    { to: '/review', icon: Search, label: 'Review Queue', badge: true },
  ]},
];

function SidebarContent({ onNavClick }: { onNavClick?: () => void }) {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const { data: reviewItems } = useReviewQueue();
  const reviewCount = reviewItems?.length ?? 0;
  const initials = user?.email?.slice(0, 2).toUpperCase() ?? 'FA';

  async function handleLogout() {
    await api.auth.logout().catch(() => {});
    logout();
    navigate('/login');
  }

  return (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-4 py-5 border-b border-white/10 flex-shrink-0">
        <div className="w-9 h-9 bg-brand-gold rounded-xl flex items-center justify-center flex-shrink-0">
          <Shield size={18} className="text-brand-blue" />
        </div>
        <div>
          <div className="text-white font-bold text-sm leading-tight">ShepherdDNS</div>
          <div className="text-white/50 text-[10px] leading-tight">Wise boundaries</div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {NAV.map(group => (
          <div key={group.section} className="mb-2">
            <div className="text-white/35 text-[10px] font-bold uppercase tracking-widest px-2 py-2">
              {group.section}
            </div>
            {group.items.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onNavClick}
                className={({ isActive }) => clsx(
                  'flex items-center gap-2.5 px-2.5 py-2 rounded-lg mb-0.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'text-white/60 hover:bg-white/8 hover:text-white'
                )}
              >
                <item.icon size={16} className="flex-shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.badge && reviewCount > 0 && (
                  <span className="bg-brand-coral text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
                    {reviewCount}
                  </span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="mt-2">
          <NavLink
            to="/settings"
            onClick={onNavClick}
            className={({ isActive }) => clsx(
              'flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-all',
              isActive ? 'bg-white/15 text-white' : 'text-white/60 hover:bg-white/8 hover:text-white'
            )}
          >
            <Settings size={16} />
            <span>Settings</span>
          </NavLink>
        </div>
      </nav>

      {/* User footer */}
      <div className="border-t border-white/10 px-3 py-3 flex items-center gap-2 flex-shrink-0">
        <div className="w-7 h-7 rounded-full bg-brand-blue-pale text-brand-blue flex items-center justify-center text-xs font-bold flex-shrink-0">
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-white text-xs font-semibold truncate">{user?.email}</div>
          <div className="text-white/40 text-[10px]">Family Admin</div>
        </div>
        <button onClick={handleLogout} className="text-white/40 hover:text-white transition-colors p-1">
          <LogOut size={15} />
        </button>
      </div>
    </div>
  );
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  useTokenRefresh();

  return (
    <div className="flex h-screen overflow-hidden bg-surface-bg">
      {/* ── Desktop sidebar (always visible ≥ lg) ─────────────── */}
      <aside className="hidden lg:flex w-56 bg-brand-blue flex-col flex-shrink-0">
        <SidebarContent />
      </aside>

      {/* ── Mobile sidebar drawer ──────────────────────────────── */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          {/* Drawer */}
          <aside className="relative w-64 bg-brand-blue flex flex-col shadow-xl">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 text-white/60 hover:text-white"
            >
              <X size={20} />
            </button>
            <SidebarContent onNavClick={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      {/* ── Main content ─────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile topbar */}
        <div className="lg:hidden flex items-center justify-between px-4 py-3 bg-white border-b border-surface-border flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-brand-blue rounded-lg flex items-center justify-center">
              <Shield size={14} className="text-brand-gold" />
            </div>
            <span className="font-bold text-sm text-brand-blue">ShepherdDNS</span>
          </div>
          <button
            onClick={() => setMobileOpen(true)}
            className="text-content-secondary hover:text-content-primary p-1"
          >
            <Menu size={22} />
          </button>
        </div>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
