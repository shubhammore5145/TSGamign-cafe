import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import { adminLogout, isAdminLoggedIn, isStaffLoggedIn, getStaffUser } from '../../utils/adminAuth';
import {
  LayoutDashboard,
  Calendar,
  Users,
  LogOut,
  Gamepad2,
  Zap,
  Menu,
  X,
  Clock,
  UserCheck,
  ShieldCheck,
  ExternalLink,
  Coffee,
  Contact,
  Volume2,
  VolumeX,
  BellRing,
} from 'lucide-react';
import { useBookingAutoManager } from '../../hooks/useBookingAutoManager';
import { useSessionAlarmWatcher } from '../../hooks/useSessionAlarmWatcher';
import {
  subscribeTimerAudioState,
  setSoundEnabled,
  unlockTimerAudio,
  testTimerSound,
} from '../../utils/timerAlarmAudio';
import { useToast } from '../../context/ToastContext';
import './Admin.css';

export default function AdminLayout() {
  // Real-time automatic manager: auto-frees PS console & marks booking completed when time ends
  useBookingAutoManager();
  // Global 30-second timer sound & background/screen-off alert watcher across all admin tabs
  const { runningCount, criticalCount } = useSessionAlarmWatcher();
  const toast = useToast();

  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [audioState, setAudioState] = useState({
    enabled: true,
    unlocked: false,
    keepAliveActive: false,
    notificationPermission: 'default',
  });

  useEffect(() => {
    return subscribeTimerAudioState(setAudioState);
  }, []);

  const handleToggleSound = async () => {
    if (!audioState.enabled) {
      setSoundEnabled(true);
      await unlockTimerAudio({ requestNotification: true, playConfirmBeep: true });
      toast.success('30s Sound Alert ON 🔊', 'Timer alarm will ring at 30 seconds left (even with screen off).');
      return;
    }

    if (!audioState.unlocked) {
      await unlockTimerAudio({ requestNotification: true, playConfirmBeep: true });
      toast.success('Background Alarm Armed 🔔', 'Screen-off 30s sound & vibration alerts are now active!');
      return;
    }

    setSoundEnabled(false);
    toast.info('Timer Sound Muted 🔇', '30-second audio alarms are muted.');
  };

  const handleArmBackgroundSound = async () => {
    setSoundEnabled(true);
    await testTimerSound();
    toast.success('30s Sound Armed! 🔊', 'Test alarm played. Sound will ring even if screen is locked.');
  };

  const isAdmin = isAdminLoggedIn();
  const isStaff = isStaffLoggedIn();
  const staffUser = getStaffUser();

  const handleSignOut = () => {
    adminLogout();
    navigate('/login');
  };

  // Role-based Navigation Links (Available to both Admin & Staff!)
  const navLinks = [
    {
      to: '/admin/dashboard',
      label: isAdmin ? 'Dashboard' : 'Duty Dashboard',
      shortLabel: 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      to: '/admin/bookings',
      label: isAdmin ? 'PlayStation Bookings & Counter' : 'Staff Booking Counter',
      shortLabel: 'Booking',
      icon: Gamepad2,
    },
    { to: '/admin/sessions', label: 'Live Sessions', shortLabel: 'Live', icon: Zap },
    { to: '/admin/timer', label: 'Big Timer', shortLabel: 'Timer', icon: Clock },
    {
      to: '/admin/food',
      label: isAdmin ? 'Food Sale & Stock' : 'Cafe POS Counter',
      shortLabel: isAdmin ? 'Food Sale' : 'Cafe POS',
      icon: Coffee,
    },
    {
      to: '/admin/users',
      label: 'Gamers & Customers',
      shortLabel: 'Gamers',
      icon: Users,
    },
    ...(isAdmin
      ? [
          { to: '/admin/setups', label: 'PlayStation Setups', shortLabel: 'Setups', icon: Gamepad2 },
          { to: '/admin/staff', label: 'Staff Management', shortLabel: 'Staff', icon: Users },
        ]
      : []),
  ];

  return (
    <div className="admin-layout">
      {/* Sidebar */}
      <aside className={`admin-sidebar ${sidebarOpen ? 'admin-sidebar--open' : ''}`}>
        <div className="admin-sidebar__logo">
          <img
            src="/images/logo.png"
            alt="TS Gaming Cafe"
            style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: '50%', flexShrink: 0, filter: 'drop-shadow(0 0 8px rgba(6, 182, 212, 0.4))' }}
          />
          <div>
            <div className="admin-sidebar__logo-text">TS Gaming Café</div>
            <div className="admin-sidebar__logo-sub">
              {isAdmin ? 'ADMIN PORTAL' : 'STAFF DUTY DESK'}
            </div>
          </div>
        </div>

        {/* User Identity Chip in Sidebar */}
        <div style={{
          margin: '12px 14px',
          padding: '10px 12px',
          borderRadius: 'var(--radius-md)',
          background: isAdmin ? 'rgba(245, 158, 11, 0.1)' : 'rgba(147, 51, 234, 0.12)',
          border: `1px solid ${isAdmin ? 'rgba(245, 158, 11, 0.25)' : 'rgba(147, 51, 234, 0.25)'}`,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}>
          <div style={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: isAdmin ? 'linear-gradient(135deg, #f59e0b, #d97706)' : 'linear-gradient(135deg, #9333ea, #06b6d4)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '0.85rem',
            flexShrink: 0,
          }}>
            {isAdmin ? '👑' : <UserCheck size={16} />}
          </div>
          <div style={{ overflow: 'hidden' }}>
            <div style={{
              fontSize: '0.8rem',
              fontWeight: 700,
              color: '#fff',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}>
              {isAdmin ? 'Super Admin' : (staffUser?.name || 'Staff')}
            </div>
            <div style={{
              fontSize: '0.68rem',
              color: isAdmin ? '#f59e0b' : 'var(--color-primary-light)',
              fontWeight: 600,
            }}>
              {isAdmin ? 'Full Owner Access' : (staffUser?.role || 'Staff Operator')}
            </div>
          </div>
        </div>

        <nav className="admin-sidebar__nav">
          <div className="admin-sidebar__section-label">
            {isAdmin ? 'Cafe & System Control' : 'Duty Operations'}
          </div>
          {navLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `admin-nav-link ${isActive ? 'admin-nav-link--active' : ''}`
              }
              onClick={() => setSidebarOpen(false)}
            >
              <Icon size={16} /> {label}
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar__footer" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="admin-nav-link"
            style={{ color: 'var(--color-text-dim)', fontSize: '0.8rem' }}
          >
            <ExternalLink size={14} /> View Website
          </a>

          <button
            className="admin-nav-link"
            style={{ color: 'var(--color-danger)' }}
            onClick={handleSignOut}
          >
            <LogOut size={16} /> Sign Out ({isAdmin ? 'Admin' : 'Staff'})
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="admin-main">
        {/* Topbar */}
        <header className="admin-topbar">
          <div className="admin-topbar__brand-wrap">
            <button
              className="btn btn-icon btn-ghost admin-mobile-toggle"
              onClick={() => setSidebarOpen((v) => !v)}
              id="admin-sidebar-toggle"
              aria-label="Toggle navigation menu"
            >
              {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <span className="admin-topbar__title">
              ⚡ TS Gaming<span className="admin-topbar__title-suffix"> Café</span>
            </span>
          </div>

          <div className="admin-topbar__user">
            {/* 30s Timer Sound Control Pill */}
            <div className="admin-sound-controls">
              <button
                type="button"
                className={`admin-sound-pill ${
                  !audioState.enabled
                    ? 'is-muted'
                    : !audioState.unlocked
                    ? 'is-needs-arm'
                    : criticalCount > 0
                    ? 'is-ringing'
                    : 'is-armed'
                }`}
                onClick={handleToggleSound}
                title={
                  !audioState.enabled
                    ? 'Timer 30s Sound Muted — Tap to Unmute'
                    : !audioState.unlocked
                    ? 'Tap to arm 30s timer sound for screen-off mode'
                    : '30s Timer Sound ON (Works even with phone screen off) — Tap to Mute'
                }
              >
                {!audioState.enabled ? (
                  <VolumeX size={14} />
                ) : !audioState.unlocked ? (
                  <BellRing size={14} />
                ) : (
                  <Volume2 size={14} />
                )}
                <span className="admin-sound-pill__label">
                  {!audioState.enabled
                    ? 'Muted'
                    : !audioState.unlocked
                    ? 'Arm 30s'
                    : '30s ON'}
                </span>
                {audioState.enabled && audioState.unlocked && audioState.keepAliveActive && (
                  <span className="admin-sound-live-dot" title="Screen-off keep-alive active" />
                )}
              </button>

              <button
                type="button"
                className="admin-sound-test-btn"
                onClick={handleArmBackgroundSound}
                title="Test 30-second Alarm Sound & Notification"
                aria-label="Test timer alarm sound"
              >
                Test
              </button>
            </div>

            {/* Role Chip */}
            <div className={`admin-topbar__role-chip ${isAdmin ? 'is-admin' : ''}`}>
              <div className="admin-topbar__role-avatar">
                {isAdmin ? '👑' : '👤'}
              </div>
              <span className="admin-topbar__role-text">
                {isAdmin ? 'Super Admin' : (staffUser?.name || 'Staff Desk')}
              </span>
            </div>
          </div>
        </header>

        {/* One-tap prompt if a live timer is running & mobile audio needs initial gesture unlock */}
        {runningCount > 0 && audioState.enabled && !audioState.unlocked && (
          <button
            type="button"
            className="admin-sound-arm-banner"
            onClick={handleArmBackgroundSound}
          >
            <BellRing size={15} />
            <span>
              <strong>{runningCount} live timer running</strong> — Tap here once to keep <strong>30s sound alarm</strong> active even when phone screen is OFF
            </span>
          </button>
        )}

        {/* Page content rendered by nested routes */}
        <main className="admin-content">
          <Outlet />
        </main>

        {/* Mobile Bottom Navigation Bar (Visible on phones) */}
        <nav className="admin-mobile-bottom-nav">
          {navLinks.map(({ to, shortLabel, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `admin-mobile-bottom-tab ${isActive ? 'admin-mobile-bottom-tab--active' : ''}`
              }
            >
              <Icon size={18} />
              <span>{shortLabel}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="admin-sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
}
