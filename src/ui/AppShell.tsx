import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExamTrack } from '../types';
import { fmtClock } from '../lib/date';
import { isCloudConfigured } from '../lib/supabase';
import { applyTheme } from '../lib/theme';
import { bucketiseQuestionRevisions } from '../mppsc/revision';
import { usePractice } from '../store/practiceStore';
import { downloadBackup } from '../store/db';
import { dashboardStats } from '../store/selectors';
import { useStore } from '../store/store';
import { CommandPalette } from './CommandPalette';
import { HubTabs, Modal } from './components';
import { useFocusTimer } from './focusTimer';
import { attachSwipeDismiss } from './gestures';
import { Icon, type IconName } from './icons';
import { useRoute } from './router';
import { useToast } from './toast';

interface HubDef {
  id: 'today' | 'focus' | 'practice' | 'syllabus' | 'library';
  icon: IconName;
  label: string;
  defaultTo: string;
  badge?: number;
  badgeTone?: 'warn' | 'neutral';
  tabs: Array<{ to: string; label: string; badge?: number }>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [route, navigateTo] = useRoute();
  const { db, updateSettings, authState, syncStatus, flushSync } = useStore();
  const { questionIndex, mistakes, revisions, tests } = usePractice();
  const timer = useFocusTimer();
  const { push } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('mup.sidebar.collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const sidebarRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    if (backdropRef.current) backdropRef.current.style.opacity = '';
  }, []);

  useEffect(() => {
    closeDrawer();
  }, [route, closeDrawer]);

  // Global hotkeys (Ctrl+K command palette, '?' study guide, Escape closes drawer)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape' && drawerOpen) {
        e.preventDefault();
        closeDrawer();
        menuBtnRef.current?.focus();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === '?' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        e.preventDefault();
        setHelpOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, closeDrawer]);

  // 1:1 left-swipe gesture to dismiss mobile drawer with velocity release
  useEffect(() => {
    if (!drawerOpen) return;
    const sidebar = sidebarRef.current;
    const backdrop = backdropRef.current;
    if (!sidebar) return;
    return attachSwipeDismiss(sidebar, {
      axis: 'x',
      direction: -1,
      dismissRatio: 0.34,
      velocityThreshold: 0.4,
      canStart: () => window.innerWidth <= 1024,
      onProgress: (p) => {
        if (backdrop) backdrop.style.opacity = String(Math.max(0.15, 1 - p * 0.85));
      },
      onDismiss: () => {
        closeDrawer();
      },
    });
  }, [drawerOpen, closeDrawer]);

  const stats = useMemo(() => dashboardStats(db), [db]);
  const validRevs = useMemo(() => revisions.filter((r) => questionIndex.has(r.question_id)), [revisions, questionIndex]);
  const revBuckets = useMemo(() => bucketiseQuestionRevisions(validRevs), [validRevs]);
  const dueQRev = revBuckets.overdue.length + revBuckets.dueToday.length;
  const openMistakes = useMemo(() => mistakes.filter((m) => m.status === 'open' && questionIndex.has(m.question_id)).length, [mistakes, questionIndex]);
  const unfinishedTest = useMemo(() => tests.find((t) => t.status === 'in_progress' || t.status === 'paused'), [tests]);

  const track = db.settings.examTrack;
  const showUpsc = track === 'upsc' || track === 'combined';
  const showMppsc = track === 'mppsc' || track === 'combined';
  const pendingTasksToday = Math.max(0, stats.tasks.today - stats.tasks.done);
  const dueUpscRev = stats.revision.dueToday + stats.revision.overdue;

  const hubs = useMemo<HubDef[]>(() => {
    const syllabusTabs: HubDef['tabs'] = [];
    if (showMppsc) syllabusTabs.push({ to: '/mppsc-syllabus', label: 'MPPSC 2026' });
    if (showUpsc) {
      syllabusTabs.push(
        { to: '/syllabus', label: 'UPSC 2027' },
        { to: '/revision', label: 'Revision R1–R5', badge: dueUpscRev },
        { to: '/lectures', label: 'Geo Lectures' },
        { to: '/tests', label: 'Mock Logs' },
        { to: '/answers', label: 'Answer Writing' },
      );
    }

    return [
      {
        id: 'today',
        icon: 'today',
        label: 'Today',
        defaultTo: '/dashboard',
        badge: pendingTasksToday,
        badgeTone: 'neutral',
        tabs: [
          { to: '/dashboard', label: 'Overview' },
          { to: '/tasks', label: 'Planner', badge: pendingTasksToday },
          { to: '/calendar', label: 'Calendar' },
        ],
      },
      {
        id: 'focus',
        icon: 'timer',
        label: 'Focus',
        defaultTo: '/timer',
        tabs: [
          { to: '/timer', label: 'Focus Timer' },
          { to: '/forest', label: 'Forest Canopy' },
          { to: '/hours', label: 'Study Hours' },
        ],
      },
      {
        id: 'practice',
        icon: 'testCentre',
        label: 'Practice',
        defaultTo: '/test-centre',
        badge: openMistakes + dueQRev,
        tabs: [
          { to: '/test-centre', label: track === 'upsc' ? 'UPSC PYQs' : 'PYQ Papers' },
          { to: '/topic', label: 'Topic Drill' },
          { to: '/smart', label: 'Smart Practice' },
          { to: '/mistakes', label: 'Mistakes', badge: openMistakes },
          { to: '/q-revision', label: 'Due Questions', badge: dueQRev },
        ],
      },
      {
        id: 'syllabus',
        icon: 'syllabus',
        label: 'Syllabus',
        defaultTo: showMppsc ? '/mppsc-syllabus' : '/syllabus',
        badge: dueUpscRev,
        tabs: syllabusTabs,
      },
      {
        id: 'library',
        icon: 'bank',
        label: 'Library',
        defaultTo: '/bank',
        tabs: [
          { to: '/bank', label: 'Question Bank' },
          { to: '/analytics', label: 'Analytics' },
          { to: '/current-affairs', label: 'Current Affairs' },
        ],
      },
    ];
  }, [showMppsc, showUpsc, track, pendingTasksToday, openMistakes, dueQRev, dueUpscRev]);

  const activeHub = useMemo(() => {
    const normalized = route === '/custom' ? '/topic' : route;
    if (normalized === '/runner' || normalized === '/report') return hubs.find((h) => h.id === 'practice')!;
    return hubs.find((h) => h.tabs.some((t) => t.to === normalized)) ?? null;
  }, [route, hubs]);

  const toggleCollapsed = () =>
    setCollapsed((v) => {
      const next = !v;
      try {
        localStorage.setItem('mup.sidebar.collapsed', String(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  const theme = db.settings.theme;
  const formatHours = (minutes: number) => {
    const hours = Math.round((minutes / 60) * 100) / 100;
    return `${hours} ${hours === 1 ? 'h' : 'hrs'}`;
  };

  const titleFor = (r: string) => {
    if (r === '/runner') return 'Test Runner';
    if (r === '/report') return 'Test Report';
    if (r === '/settings') return 'Settings & Backups';
    const tab = activeHub?.tabs.find((t) => t.to === r || (r === '/custom' && t.to === '/topic'));
    if (activeHub && tab) return activeHub.id === 'focus' && tab.to === 'Focus Timer' ? 'Focus' : activeHub.label === tab.label ? activeHub.label : `${activeHub.label} · ${tab.label}`;
    return activeHub?.label ?? 'Today';
  };

  const setTrack = (next: ExamTrack) => {
    updateSettings({ examTrack: next });
    push(`Switched track to ${next === 'combined' ? 'Combined (UPSC + MPPSC)' : next.toUpperCase()}`, 'info');
  };

  return (
    <div className={`shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <div
        ref={backdropRef}
        className={`sidebar-backdrop ${drawerOpen ? 'show' : ''}`}
        aria-hidden={!drawerOpen}
        onClick={closeDrawer}
      />

      <aside ref={sidebarRef} className={`sidebar ${drawerOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div className="brand">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
          <div className="brand-copy">
            <div className="brand-wordmark">PrePTracK</div>
            <div className="brand-sub">
              {track === 'upsc' ? `CSE ${db.settings.targetExamYear}` : track === 'mppsc' ? 'MPPSC 2026' : `CSE ${db.settings.targetExamYear} · MPPSC`}
            </div>
          </div>
          <button
            className="sidebar-collapse-btn"
            onClick={toggleCollapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={15} />
          </button>
        </div>

        <div className="sidebar-scroll">
          <div className="nav-section">Workspaces</div>
          <nav className="nav">
            {hubs.map((hub) => {
              const isCurrent = activeHub?.id === hub.id;
              return (
                <button
                  key={hub.id}
                  title={collapsed ? hub.label : undefined}
                  aria-label={hub.label}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`nav-item ${isCurrent ? 'active' : ''}`}
                  onClick={() => navigateTo(hub.defaultTo)}
                >
                  <span className="ico">
                    <Icon name={hub.icon} size={17} />
                  </span>
                  <span className="nav-label">{hub.label}</span>
                  {hub.badge && hub.badge > 0 ? (
                    <span className={`nav-badge ${hub.badgeTone === 'neutral' ? 'neutral' : ''}`}>{hub.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {activeHub && activeHub.tabs.length > 1 && (
            <>
              <div className="nav-section">{activeHub.label}</div>
              <nav className="nav">
                {activeHub.tabs.map((tab) => {
                  const isTab = route === tab.to || (route === '/custom' && tab.to === '/topic');
                  return (
                    <button
                      key={tab.to}
                      title={collapsed ? tab.label : undefined}
                      aria-current={isTab ? 'page' : undefined}
                      className={`nav-item sub-nav ${isTab ? 'active' : ''}`}
                      onClick={() => navigateTo(tab.to)}
                    >
                      <span className="nav-label">{tab.label}</span>
                      {tab.badge && tab.badge > 0 ? <span className="nav-badge neutral">{tab.badge}</span> : null}
                    </button>
                  );
                })}
              </nav>
            </>
          )}

          <div className="nav-section">System</div>
          <nav className="nav">
            <button
              title={collapsed ? 'Settings & Backup' : undefined}
              aria-current={route === '/settings' ? 'page' : undefined}
              className={`nav-item ${route === '/settings' ? 'active' : ''}`}
              onClick={() => navigateTo('/settings')}
            >
              <span className="ico">
                <Icon name="settings" size={17} />
              </span>
              <span className="nav-label">Settings &amp; Backup</span>
            </button>
            <button
              title={collapsed ? 'Study Guide & Shortcuts (?)' : undefined}
              className="nav-item"
              onClick={() => {
                closeDrawer();
                setHelpOpen(true);
              }}
            >
              <span className="ico">
                <Icon name="help" size={17} />
              </span>
              <span className="nav-label">Guide &amp; Shortcuts</span>
            </button>
          </nav>
        </div>

        <div className="sidebar-foot">
          <div className="sidebar-today">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="tiny sidebar-meta-label">TODAY</span>
              <span className="tiny mono text-ok" style={{ fontWeight: 700 }}>
                {formatHours(stats.todayMinutes)} / {formatHours(db.settings.dailyTargetMinutes)}
              </span>
            </div>
            <div className="bar ok thin" style={{ marginTop: 6 }}>
              <div style={{ width: `${Math.min(100, (stats.todayMinutes / db.settings.dailyTargetMinutes) * 100)}%` }} />
            </div>
            <div className="tiny sidebar-foot-sub">
              <span>{stats.streak}d streak</span>
              <span>·</span>
              <span>{db.forest.livingTrees} trees</span>
            </div>
          </div>
          <div className="row" style={{ marginTop: 8, gap: 6 }}>
            <button
              className="btn sm ghost grow sidebar-theme"
              onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark', updateSettings)}
              title="Toggle theme"
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
              <span className="nav-label">{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
            </button>
            <button
              className="btn sm ghost btn-icon"
              onClick={() => {
                downloadBackup(db);
                push('Quick JSON backup downloaded', 'ok');
              }}
              title="Download quick backup"
              aria-label="Download quick backup"
            >
              <Icon name="download" size={15} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            ref={menuBtnRef}
            className="icon-btn menu-btn"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label="Toggle navigation drawer"
            aria-expanded={drawerOpen}
          >
            <Icon name="menu" size={18} />
          </button>
          <span className="crumb">{titleFor(route)}</span>

          <button className="command-trigger hide-sm" onClick={() => setPaletteOpen(true)} title="Search and navigate (Ctrl+K)">
            <Icon name="search" size={14} />
            <span className="command-trigger-label">Find a topic, paper or page…</span>
            <kbd className="kbd">Ctrl K</kbd>
          </button>

          <span className="spacer" />

          {/* Desktop 3-way track toggle + Mobile compact track selector (prevents 390px overflow) */}
          <div className="seg track-switcher hide-sm" role="group" aria-label="Exam track">
            {(['combined', 'mppsc', 'upsc'] as ExamTrack[]).map((t) => (
              <button key={t} className={track === t ? 'active' : ''} onClick={() => setTrack(t)}>
                {t === 'combined' ? 'Combined' : t.toUpperCase()}
              </button>
            ))}
          </div>
          <select
            className="track-select-mobile show-sm"
            aria-label="Exam track"
            value={track}
            onChange={(e) => setTrack(e.target.value as ExamTrack)}
          >
            <option value="combined">Both</option>
            <option value="mppsc">MPPSC</option>
            <option value="upsc">UPSC</option>
          </select>

          <button
            className="icon-btn show-sm"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search topics, papers or pages"
            title="Search"
          >
            <Icon name="search" size={17} />
          </button>

          {timer.isRunning && route !== '/timer' && (
            <button className="chip click ok mono" onClick={() => navigateTo('/timer')} title="Return to Focus">
              <Icon name="timer" size={13} />
              {fmtClock(timer.displaySeconds)}
            </button>
          )}

          {unfinishedTest && route !== '/runner' && (
            <button
              className="chip click warn hide-sm"
              onClick={() => navigateTo(`/runner/${encodeURIComponent(unfinishedTest.id)}`)}
              title="Resume unfinished test"
            >
              <Icon name="play" size={12} />
              Resume
            </button>
          )}

          <span className="header-divider hide-sm" aria-hidden="true" />

          {authState === 'signed-in' ? (
            <button
              className={`chip click ${syncStatus.pending > 0 ? 'warn' : syncStatus.lastError ? 'bad' : 'ok'}`}
              title={syncStatus.lastError ? `Sync issue: ${syncStatus.lastError}` : 'Synced to Supabase'}
              aria-label="Supabase sync status"
              onClick={() => void flushSync()}
            >
              <Icon name={syncStatus.syncing ? 'sync' : 'cloud'} size={13} />
              <span className="hide-sm">
                {syncStatus.syncing ? 'Syncing…' : syncStatus.pending > 0 ? `${syncStatus.pending} pending` : syncStatus.lastError ? 'Sync issue' : 'Synced'}
              </span>
            </button>
          ) : (
            <button
              className="chip click"
              title={isCloudConfigured ? 'Local mode — sign in via Settings' : 'Local-only build'}
              onClick={() => navigateTo('/settings')}
            >
              Local
            </button>
          )}

          <button
            className="icon-btn hide-sm"
            onClick={() => setHelpOpen(true)}
            aria-label="Study Guide and Keyboard Shortcuts"
            title="Guide & Shortcuts (?)"
          >
            <Icon name="help" size={16} />
          </button>

          <button
            className="icon-btn"
            onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark', updateSettings)}
            aria-label="Toggle theme"
            title="Switch colour theme"
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
          </button>
        </header>

        <main className="page">
          {activeHub && route !== '/runner' && route !== '/report' && (
            <HubTabs
              tabs={activeHub.tabs}
              current={route === '/custom' ? '/topic' : route}
              onNavigate={(to) => navigateTo(to)}
            />
          )}
          {children}
        </main>

        <nav className="mobile-tabbar" aria-label="Quick navigation">
          <button className={activeHub?.id === 'today' ? 'active' : ''} onClick={() => navigateTo('/dashboard')}>
            <Icon name="today" size={18} />
            <small>Today</small>
          </button>
          <button className={activeHub?.id === 'focus' ? 'active' : ''} onClick={() => navigateTo('/timer')}>
            <Icon name="timer" size={18} />
            <small>Focus</small>
          </button>
          <button className={activeHub?.id === 'practice' ? 'active' : ''} onClick={() => navigateTo('/test-centre')}>
            <Icon name="testCentre" size={18} />
            <small>Practice</small>
          </button>
          <button
            className={activeHub?.id === 'syllabus' ? 'active' : ''}
            onClick={() => navigateTo(showMppsc ? '/mppsc-syllabus' : '/syllabus')}
          >
            <Icon name="syllabus" size={18} />
            <small>Syllabus</small>
          </button>
          <button className={drawerOpen || activeHub?.id === 'library' || route === '/settings' ? 'active' : ''} onClick={() => setDrawerOpen(true)}>
            <Icon name="menu" size={18} />
            <small>More</small>
          </button>
        </nav>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Study Guide & Shortcuts">
        <div className="stack-sm small">
          <div>
            <strong>4:00 AM Study-Day Boundary</strong>
            <p className="muted tiny">
              Sessions and streaks between 00:00 and 03:59 count toward the evening they began rather than splitting late-night work at midnight.
            </p>
          </div>
          <div>
            <strong>Separate Revision Engines</strong>
            <p className="muted tiny">
              UPSC uses R1–R5 spaced repetition intervals (`3d → 7d → 21d → 45d` scaled by Low/Medium/High confidence). MPPSC PYQ drills use a 6-level SM-2 question scheduler.
            </p>
          </div>
          <div>
            <strong>Focus &amp; Living Forest</strong>
            <p className="muted tiny">
              Completing a focus block plants 1 tree per 10 minutes (`ceil(mins / 10)`). Your living canopy only grows—trees never wither.
            </p>
          </div>
          <hr className="divider" />
          <div className="grid cols-2" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}><span className="soft">Search / Jump</span><kbd className="kbd">Ctrl + K</kbd></div>
            <div className="row" style={{ justifyContent: 'space-between' }}><span className="soft">This Guide</span><kbd className="kbd">?</kbd></div>
            <div className="row" style={{ justifyContent: 'space-between' }}><span className="soft">Focus Start / Pause</span><kbd className="kbd">Space</kbd></div>
            <div className="row" style={{ justifyContent: 'space-between' }}><span className="soft">Test Prev / Next</span><kbd className="kbd">[ / ]</kbd></div>
            <div className="row" style={{ justifyContent: 'space-between' }}><span className="soft">Flag / Zen View</span><kbd className="kbd">F / D</kbd></div>
            <div className="row" style={{ justifyContent: 'space-between' }}><span className="soft">Close Dialogs</span><kbd className="kbd">Esc</kbd></div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
