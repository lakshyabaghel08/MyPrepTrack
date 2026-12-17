import React, { useEffect, useMemo, useState } from 'react';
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
import { useFocusTimer } from './focusTimer';
import { useRoute } from './router';
import { useToast } from './toast';

interface NavItem {
  to: string;
  icon: string;
  label: string;
  track?: 'upsc' | 'mppsc' | 'shared';
  badge?: number;
  badgeTone?: 'warn' | 'neutral';
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [route, navigateTo] = useRoute();
  const { db, updateSettings, authState, syncStatus, flushSync } = useStore();
  const { mistakes, revisions, tests } = usePractice();
  const timer = useFocusTimer();
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('mup.sidebar.collapsed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => { setOpen(false); }, [route]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const stats = useMemo(() => dashboardStats(db), [db]);
  const revBuckets = useMemo(() => bucketiseQuestionRevisions(revisions), [revisions]);
  const dueQRev = revBuckets.overdue.length + revBuckets.dueToday.length;
  const openMistakes = useMemo(() => mistakes.filter((m) => m.status === 'open').length, [mistakes]);
  const unfinishedTest = useMemo(() => tests.find((t) => t.status === 'in_progress' || t.status === 'paused'), [tests]);

  const track = db.settings.examTrack;
  const showUpsc = track === 'upsc' || track === 'combined';
  const showMppsc = track === 'mppsc' || track === 'combined';

  const sections = useMemo(() => {
    const list: Array<{ section: string; items: NavItem[] }> = [
      {
        section: 'Workspace',
        items: [
          { to: '/dashboard', icon: '◉', label: 'Today' },
          { to: '/timer', icon: '⏱', label: 'Focus Sanctuary' },
          { to: '/forest', icon: '🌲', label: 'Forest Canopy' },
          { to: '/tasks', icon: '✓', label: 'Daily Planner', badge: Math.max(0, stats.tasks.today - stats.tasks.done), badgeTone: 'neutral' },
          { to: '/calendar', icon: '▦', label: 'Calendar' },
        ],
      },
    ];

    if (showMppsc) {
      list.push({
        section: 'MPPSC Prelims & Mains',
        items: [
          { to: '/test-centre', icon: '📝', label: 'PYQ Test Centre' },
          { to: '/topic', icon: '🎯', label: 'Topic Practice' },
          { to: '/smart', icon: '✦', label: 'Smart Practice' },
          { to: '/mistakes', icon: '⚑', label: 'Mistake Book', badge: openMistakes },
          { to: '/q-revision', icon: '↻', label: 'Question Revision', badge: dueQRev },
          { to: '/mppsc-syllabus', icon: '📖', label: 'MPPSC 2026 Syllabus' },
        ],
      });
    }

    if (showUpsc) {
      list.push({
        section: 'UPSC CSE',
        items: [
          { to: '/syllabus', icon: '☰', label: 'UPSC Syllabus' },
          { to: '/revision', icon: '↻', label: 'UPSC Revision R1–R5', badge: stats.revision.dueToday + stats.revision.overdue },
          { to: '/lectures', icon: '▶', label: 'Geo Lectures' },
          { to: '/tests', icon: '📊', label: 'Mock Test Log' },
          { to: '/answers', icon: '✎', label: 'Answer Writing' },
          ...(track === 'upsc' ? [{ to: '/test-centre', icon: '📝', label: 'UPSC PYQ Practice' }] : []),
        ],
      });
    }

    list.push({
      section: 'Knowledge & Insights',
      items: [
        { to: '/current-affairs', icon: '📰', label: 'Current Affairs' },
        { to: '/hours', icon: '▥', label: 'Study Hours' },
        { to: '/analytics', icon: '◭', label: 'Analytics' },
        { to: '/bank', icon: '🗄', label: 'Question Bank' },
      ],
    });

    return list;
  }, [showMppsc, showUpsc, track, stats, openMistakes, dueQRev]);

  const toggleCollapsed = () =>
    setCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem('mup.sidebar.collapsed', String(next)); } catch { /* ignore */ }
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
    return sections.flatMap((s) => s.items).find((i) => i.to === r)?.label ?? 'Today';
  };

  const setTrack = (next: ExamTrack) => {
    updateSettings({ examTrack: next });
    push(`Switched track to ${next === 'combined' ? 'Combined (UPSC + MPPSC)' : next.toUpperCase()}`, 'info');
  };

  return (
    <div className={`shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      {open && <div className="sidebar-backdrop show" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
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
            {collapsed ? '›' : '‹'}
          </button>
        </div>

        {sections.map((sec) => (
          <React.Fragment key={sec.section}>
            <div className="nav-section">{sec.section}</div>
            <nav className="nav">
              {sec.items.map((item) => (
                <button
                  key={item.to}
                  title={collapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={`nav-item ${route === item.to ? 'active' : ''}`}
                  onClick={() => navigateTo(item.to)}
                >
                  <span className="ico">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span className={`nav-badge ${item.badgeTone === 'neutral' ? 'neutral' : ''}`}>{item.badge}</span>
                  ) : null}
                </button>
              ))}
            </nav>
          </React.Fragment>
        ))}

        <div className="nav-section">System</div>
        <nav className="nav" style={{ paddingBottom: 6 }}>
          <button
            title={collapsed ? 'Settings & Backup' : undefined}
            className={`nav-item ${route === '/settings' ? 'active' : ''}`}
            onClick={() => navigateTo('/settings')}
          >
            <span className="ico">⚙</span>
            <span className="nav-label">Settings & Backup</span>
          </button>
        </nav>

        <div className="sidebar-foot">
          <div className="card card-pad sidebar-today" style={{ padding: '10px 12px' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="tiny" style={{ fontWeight: 700, color: '#93a3c4', letterSpacing: '0.06em' }}>TODAY</span>
              <span className="tiny mono" style={{ fontWeight: 700, color: 'var(--ok)' }}>
                {formatHours(stats.todayMinutes)} / {formatHours(db.settings.dailyTargetMinutes)}
              </span>
            </div>
            <div className="bar ok thin" style={{ marginTop: 6 }}>
              <div style={{ width: `${Math.min(100, (stats.todayMinutes / db.settings.dailyTargetMinutes) * 100)}%` }} />
            </div>
            <div className="tiny" style={{ marginTop: 6, color: '#b6c2da' }}>
              🔥 {stats.streak}d streak · 🌲 {db.forest.livingTrees} trees
            </div>
          </div>
          <div className="row" style={{ marginTop: 8, gap: 6 }}>
            <button
              className="btn sm ghost grow sidebar-theme"
              onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark', updateSettings)}
              title="Toggle theme"
            >
              <span>{theme === 'dark' ? '☾' : '☀'}</span>
              <span className="nav-label">{theme === 'dark' ? 'Dark' : 'Light'}</span>
            </button>
            <button
              className="btn sm ghost"
              onClick={() => { downloadBackup(db); push('Quick JSON backup downloaded', 'ok'); }}
              title="Download quick backup"
            >
              ⤓
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Menu">
            ☰
          </button>
          <span className="crumb">{titleFor(route)}</span>

          <div className="seg track-switcher" role="group" aria-label="Exam track">
            {(['combined', 'mppsc', 'upsc'] as ExamTrack[]).map((t) => (
              <button key={t} className={track === t ? 'active' : ''} onClick={() => setTrack(t)}>
                {t === 'combined' ? 'Combined' : t.toUpperCase()}
              </button>
            ))}
          </div>

          <span className="spacer" />

          {timer.isRunning && route !== '/timer' && (
            <button className="chip click ok mono" onClick={() => navigateTo('/timer')} title="Return to Focus Sanctuary">
              ⏱ {fmtClock(timer.displaySeconds)}
            </button>
          )}

          {unfinishedTest && route !== '/runner' && (
            <button
              className="chip click warn"
              onClick={() => navigateTo(`/runner/${encodeURIComponent(unfinishedTest.id)}`)}
              title="Resume unfinished test"
            >
              ▶ Resume test
            </button>
          )}

          <button className="btn xs ghost" onClick={() => setPaletteOpen(true)} title="Command Palette (Ctrl+K)">
            <span>⌘K</span>
            <span className="hide-sm">Search</span>
          </button>

          {authState === 'signed-in' ? (
            <button
              className={`chip click ${syncStatus.pending > 0 ? 'warn' : syncStatus.lastError ? 'bad' : 'ok'}`}
              title={syncStatus.lastError ? `Sync issue: ${syncStatus.lastError}` : 'Synced to Supabase'}
              onClick={() => void flushSync()}
            >
              {syncStatus.syncing ? '⟳ Syncing…' : syncStatus.pending > 0 ? `⚠ ${syncStatus.pending} pending` : syncStatus.lastError ? '⚠ Sync issue' : '☁ Synced'}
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
            className="icon-btn"
            onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark', updateSettings)}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </header>

        <main className="page">{children}</main>

        {/* Mobile bottom tab bar inspired by MyMPPSC */}
        <nav className="mobile-tabbar" aria-label="Quick navigation">
          <button className={route === '/dashboard' ? 'active' : ''} onClick={() => navigateTo('/dashboard')}>
            <span>◉</span>
            <small>Today</small>
          </button>
          <button className={route === '/timer' ? 'active' : ''} onClick={() => navigateTo('/timer')}>
            <span>⏱</span>
            <small>Focus</small>
          </button>
          <button className={route === '/test-centre' ? 'active' : ''} onClick={() => navigateTo('/test-centre')}>
            <span>📝</span>
            <small>Tests</small>
          </button>
          <button className={route === '/tasks' ? 'active' : ''} onClick={() => navigateTo('/tasks')}>
            <span>✓</span>
            <small>Plan</small>
          </button>
          <button onClick={() => setOpen(true)}>
            <span>☰</span>
            <small>More</small>
          </button>
        </nav>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
