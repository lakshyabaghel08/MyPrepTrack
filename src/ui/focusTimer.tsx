import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fmtClock } from '../lib/date';
import { uid } from '../lib/id';
import { useStore } from '../store/store';
import { useToast } from './toast';
import { Icon } from './icons';
import { navigate } from './router';
import { soundEngine, triggerHaptic, type SoundscapeId } from './soundEngine';

export type TimerMode = 'pomodoro' | 'stopwatch';
export type TimerPhase = 'focus' | 'break';
export type TimerDisplayStyle = 'flip' | 'circular';
export type AtmosphereChoice = SoundscapeId | 'night';

export interface FocusTimerSettings {
  mode: TimerMode;
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  breaksEnabled: boolean;
  soundscape: SoundscapeId;
  atmosphere: AtmosphereChoice;
  soundEnabled: boolean;
  volume: number;
  mindfulnessEnabled: boolean;
  mindfulnessInterval: number;
  timerDisplay: TimerDisplayStyle;
}

const DEFAULT_SETTINGS: FocusTimerSettings = {
  mode: 'pomodoro',
  focusMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  breaksEnabled: true,
  soundscape: 'woodland',
  atmosphere: 'woodland',
  soundEnabled: false,
  volume: 50,
  mindfulnessEnabled: false,
  mindfulnessInterval: 5,
  timerDisplay: 'flip',
};

const LS_STATE = 'mup.focus-timer.v2';
const LS_SETTINGS = 'mup.focus-timer.settings.v2';
const LS_LOGGED = 'mup.focus-timer.logged.v2';
export const MIN_LOGGABLE_SECONDS = 12;

interface PersistedRuntime {
  sessionId: string;
  mode: TimerMode;
  phase: TimerPhase;
  isRunning: boolean;
  elapsedSeconds: number;
  targetSeconds: number;
  startedAt: string | null;
  lastTickAt: number | null;
  taskName: string;
  completedPomodoros: number;
  lastMindfulnessMinute: number;
}

function loadSettings(): FocusTimerSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadRuntime(settings: FocusTimerSettings): PersistedRuntime {
  try {
    const raw = localStorage.getItem(LS_STATE);
    if (raw) {
      const p = JSON.parse(raw) as PersistedRuntime;
      if (p && typeof p.elapsedSeconds === 'number') {
        if (p.isRunning && p.lastTickAt) {
          const gap = Math.max(0, Math.floor((Date.now() - p.lastTickAt) / 1000));
          p.elapsedSeconds += gap;
          p.lastTickAt = Date.now();
        }
        return p;
      }
    }
  } catch {
    /* ignore */
  }
  return {
    sessionId: uid('ft'),
    mode: settings.mode,
    phase: 'focus',
    isRunning: false,
    elapsedSeconds: 0,
    targetSeconds: settings.focusMinutes * 60,
    startedAt: null,
    lastTickAt: null,
    taskName: '',
    completedPomodoros: 0,
    lastMindfulnessMinute: 0,
  };
}

interface FocusTimerCtx {
  settings: FocusTimerSettings;
  updateTimerSettings: (patch: Partial<FocusTimerSettings>) => void;
  phase: TimerPhase;
  mode: TimerMode;
  isRunning: boolean;
  displaySeconds: number;
  elapsedSeconds: number;
  targetSeconds: number;
  taskName: string;
  setTaskName: (name: string) => void;
  completedPomodoros: number;
  loadingSoundscape: SoundscapeId | null;
  miniOpen: boolean;
  setMiniOpen: (v: boolean) => void;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  reset: () => void;
  completeEarly: () => void;
  skipBreak: () => void;
  openPiP: () => Promise<void>;
}

const Ctx = createContext<FocusTimerCtx | null>(null);

export function FocusTimerProvider({ children }: { children: React.ReactNode }) {
  const { addFocusSession, recordForestFocus } = useStore();
  const { push } = useToast();
  const [settings, setSettings] = useState<FocusTimerSettings>(loadSettings);
  const [runtime, setRuntime] = useState<PersistedRuntime>(() => loadRuntime(loadSettings()));
  const [loadingSoundscape, setLoadingSoundscape] = useState<SoundscapeId | null>(null);
  const [miniOpen, setMiniOpen] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;
  const pipWinRef = useRef<Window | null>(null);

  useEffect(() => {
    soundEngine.setLoadingListener(setLoadingSoundscape);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => {
    try { localStorage.setItem(LS_STATE, JSON.stringify(runtime)); } catch { /* ignore */ }
  }, [runtime]);

  // Unlock Web Audio on first user gesture (mouse OR keyboard)
  useEffect(() => {
    const unlock = () => { soundEngine.init(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Sync audio volume & playback
  useEffect(() => {
    soundEngine.setVolume(settings.volume / 100);
    const shouldPlay = settings.soundEnabled && runtime.isRunning && runtime.phase === 'focus';
    void soundEngine.apply(settings.soundscape, shouldPlay);
  }, [settings.soundEnabled, settings.soundscape, settings.volume, runtime.isRunning, runtime.phase]);

  const markSessionLogged = useCallback((sessionId: string): boolean => {
    try {
      const raw = localStorage.getItem(LS_LOGGED);
      const list: string[] = raw ? JSON.parse(raw) : [];
      if (list.includes(sessionId)) return false;
      localStorage.setItem(LS_LOGGED, JSON.stringify([...list.slice(-59), sessionId]));
      return true;
    } catch {
      return true;
    }
  }, []);

  const commitSession = useCallback(
    (r: PersistedRuntime, completed: boolean) => {
      if (r.phase !== 'focus') return;
      if (r.elapsedSeconds < MIN_LOGGABLE_SECONDS) return;
      if (!markSessionLogged(r.sessionId)) return;
      const mins = Math.max(0.2, Math.round((r.elapsedSeconds / 60) * 10) / 10);
      addFocusSession({
        startedAt: r.startedAt || new Date(Date.now() - r.elapsedSeconds * 1000).toISOString(),
        durationMinutes: mins,
        taskName: r.taskName.trim() || 'Focus study',
        sessionType: 'focus',
        completed,
      });
      if (completed) {
        const trees = Math.max(1, Math.ceil(mins / 10));
        recordForestFocus(mins, trees);
        push(`Session logged (${Math.round(mins)}m) · +${trees} tree${trees > 1 ? 's' : ''} planted in your forest!`, 'ok');
      }
    },
    [addFocusSession, recordForestFocus, markSessionLogged, push],
  );

  // Tick loop anchored to Date.now()
  useEffect(() => {
    if (!runtime.isRunning) return;
    const id = window.setInterval(() => {
      setRuntime((prev) => {
        if (!prev.isRunning) return prev;
        const now = Date.now();
        const delta = prev.lastTickAt ? Math.floor((now - prev.lastTickAt) / 1000) : 0;
        if (delta < 1) return prev;
        const nextElapsed = prev.elapsedSeconds + delta;
        const s = settingsRef.current;

        // Mindfulness bell check
        let nextMindfulMin = prev.lastMindfulnessMinute;
        if (prev.phase === 'focus' && s.mindfulnessEnabled && s.mindfulnessInterval > 0) {
          const curMin = Math.floor(nextElapsed / 60);
          if (curMin > 0 && curMin > prev.lastMindfulnessMinute && curMin % s.mindfulnessInterval === 0) {
            if (prev.mode !== 'pomodoro' || nextElapsed < prev.targetSeconds) {
              nextMindfulMin = curMin;
              void soundEngine.playBell('mindfulness');
              triggerHaptic('light');
            }
          }
        }

        // Pomodoro completion
        if (prev.mode === 'pomodoro' && nextElapsed >= prev.targetSeconds) {
          void soundEngine.playBell('timeup');
          triggerHaptic('success');
          if (prev.phase === 'focus') {
            commitSession({ ...prev, elapsedSeconds: prev.targetSeconds }, true);
            const nextCount = prev.completedPomodoros + 1;
            if (s.breaksEnabled) {
              const isLong = nextCount % s.sessionsBeforeLongBreak === 0;
              const breakMins = isLong ? s.longBreakMinutes : s.breakMinutes;
              return {
                sessionId: uid('ft'),
                mode: 'pomodoro',
                phase: 'break',
                isRunning: false,
                elapsedSeconds: 0,
                targetSeconds: breakMins * 60,
                startedAt: null,
                lastTickAt: null,
                taskName: prev.taskName,
                completedPomodoros: nextCount,
                lastMindfulnessMinute: 0,
              };
            }
            return {
              ...prev,
              sessionId: uid('ft'),
              isRunning: false,
              elapsedSeconds: 0,
              targetSeconds: s.focusMinutes * 60,
              startedAt: null,
              lastTickAt: null,
              completedPomodoros: nextCount,
              lastMindfulnessMinute: 0,
            };
          }
          // Break finished -> back to focus
          push('Break complete — ready for next focus block.', 'info');
          return {
            ...prev,
            sessionId: uid('ft'),
            phase: 'focus',
            isRunning: false,
            elapsedSeconds: 0,
            targetSeconds: s.focusMinutes * 60,
            startedAt: null,
            lastTickAt: null,
            lastMindfulnessMinute: 0,
          };
        }

        return { ...prev, elapsedSeconds: nextElapsed, lastTickAt: now, lastMindfulnessMinute: nextMindfulMin };
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [runtime.isRunning, commitSession, push]);

  // Document title sync while running
  useEffect(() => {
    if (!runtime.isRunning) {
      document.title = 'PrePTracK — UPSC & MPPSC Preparation';
      return;
    }
    const sec = runtime.mode === 'pomodoro' ? Math.max(0, runtime.targetSeconds - runtime.elapsedSeconds) : runtime.elapsedSeconds;
    document.title = `${fmtClock(sec)} · ${runtime.phase === 'break' ? 'Break' : 'Focus'} — PrePTracK`;
  }, [runtime.isRunning, runtime.elapsedSeconds, runtime.targetSeconds, runtime.mode, runtime.phase]);

  const updateTimerSettings = useCallback((patch: Partial<FocusTimerSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      setRuntime((r) => {
        if (r.isRunning) return r;
        const nextMode = patch.mode ?? r.mode;
        const nextTarget = r.phase === 'focus' ? next.focusMinutes * 60 : next.breakMinutes * 60;
        return { ...r, mode: nextMode, targetSeconds: nextTarget, elapsedSeconds: 0 };
      });
      return next;
    });
  }, []);

  const start = useCallback(() => {
    soundEngine.init();
    triggerHaptic('medium');
    setRuntime((r) => ({
      ...r,
      isRunning: true,
      startedAt: r.startedAt || new Date().toISOString(),
      lastTickAt: Date.now(),
    }));
  }, []);

  const pause = useCallback(() => {
    triggerHaptic('light');
    setRuntime((r) => ({ ...r, isRunning: false, lastTickAt: null }));
  }, []);

  const toggle = useCallback(() => {
    if (runtimeRef.current.isRunning) pause();
    else start();
  }, [start, pause]);

  const reset = useCallback(() => {
    triggerHaptic('light');
    setRuntime((r) => ({
      ...r,
      sessionId: uid('ft'),
      isRunning: false,
      elapsedSeconds: 0,
      targetSeconds: r.phase === 'focus' ? settingsRef.current.focusMinutes * 60 : settingsRef.current.breakMinutes * 60,
      startedAt: null,
      lastTickAt: null,
      lastMindfulnessMinute: 0,
    }));
  }, []);

  const completeEarly = useCallback(() => {
    const r = runtimeRef.current;
    if (r.elapsedSeconds < MIN_LOGGABLE_SECONDS) {
      push(`Focus for at least ${MIN_LOGGABLE_SECONDS}s to save a session.`, 'info');
      return;
    }
    commitSession(r, true);
    void soundEngine.playBell('timeup');
    triggerHaptic('success');
    setRuntime((prev) => ({
      ...prev,
      sessionId: uid('ft'),
      isRunning: false,
      elapsedSeconds: 0,
      targetSeconds: settingsRef.current.focusMinutes * 60,
      startedAt: null,
      lastTickAt: null,
      completedPomodoros: prev.completedPomodoros + 1,
      lastMindfulnessMinute: 0,
    }));
  }, [commitSession, push]);

  const skipBreak = useCallback(() => {
    setRuntime((r) => ({
      ...r,
      sessionId: uid('ft'),
      phase: 'focus',
      isRunning: false,
      elapsedSeconds: 0,
      targetSeconds: settingsRef.current.focusMinutes * 60,
      startedAt: null,
      lastTickAt: null,
      lastMindfulnessMinute: 0,
    }));
  }, []);

  const setTaskName = useCallback((taskName: string) => {
    setRuntime((r) => ({ ...r, taskName }));
  }, []);

  useEffect(() => () => {
    try {
      if (pipWinRef.current && !pipWinRef.current.closed) pipWinRef.current.close();
    } catch {
      /* ignore */
    }
  }, []);

  const openPiP = useCallback(async () => {
    const docPip = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<Window> } })
      .documentPictureInPicture;
    if (!docPip) {
      setMiniOpen(true);
      return;
    }
    if (pipWinRef.current && !pipWinRef.current.closed) {
      try {
        pipWinRef.current.focus();
        return;
      } catch {
        /* fall through to reopen */
      }
    }
    try {
      const pipWin = await docPip.requestWindow({ width: 320, height: 236 });
      pipWinRef.current = pipWin;
      const doc = pipWin.document;

      const style = doc.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; margin: 0; padding: 0; }
        :root {
          --bg: #F8FAFC; --surface: #FFFFFF; --surface-2: #F1F5FD;
          --line: rgba(15, 23, 42, 0.14); --text: #0F172A; --text-soft: #475569;
          --accent: #2563EB; --accent-strong: #1D4ED8; --ok: #059669;
        }
        [data-theme='dark'] {
          --bg: #070B18; --surface: #131C31; --surface-2: #1A2540;
          --line: rgba(148, 163, 184, 0.24); --text: #F8FAFC; --text-soft: #94A3B8;
          --accent: #60A5FA; --accent-strong: #2563EB; --ok: #10B981;
        }
        body {
          height: 100dvh; overflow: hidden;
          font-family: 'Poppins', 'Open Sans', system-ui, -apple-system, sans-serif;
          background: radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 65%), var(--bg);
          color: var(--text);
          display: flex; flex-direction: column; justify-content: space-between;
          padding: 14px 16px 16px;
          user-select: none; -webkit-font-smoothing: antialiased;
        }
        .pip-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .pip-status { display: inline-flex; align-items: center; gap: 7px; font-size: 10.5px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent); }
        .pip-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text-soft); opacity: 0.5; }
        .pip-dot.running { background: var(--accent); opacity: 1; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); animation: pipPulse 1.8s ease-in-out infinite; }
        @keyframes pipPulse { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(0.82); opacity: 0.55; } }
        .pip-top-right { display: flex; align-items: center; gap: 8px; }
        .pip-pct { font-size: 11.5px; font-weight: 700; color: var(--text-soft); font-variant-numeric: tabular-nums; }
        .pip-return {
          border: 1px solid var(--line); background: var(--surface); color: var(--text-soft);
          border-radius: 6px; padding: 3px 8px; font-size: 11px; font-weight: 600; cursor: pointer;
          transition: transform 90ms ease-out, color 120ms ease-out;
        }
        .pip-return:hover { color: var(--text); }
        .pip-return:active { transform: scale(0.95); }
        .pip-center { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 4px; }
        .pip-clock {
          font-size: 48px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.04;
          font-variant-numeric: tabular-nums; font-feature-settings: "zero" 0;
        }
        .pip-task {
          font-size: 12.5px; color: var(--text-soft); max-width: 100%;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .pip-bar { width: 100%; height: 3px; border-radius: 999px; background: var(--line); overflow: hidden; margin-top: 6px; }
        .pip-bar-fill { height: 100%; background: var(--accent); border-radius: 999px; transition: width 0.3s linear; width: 0%; }
        .pip-actions { display: flex; align-items: center; justify-content: center; gap: 8px; }
        .pip-btn {
          height: 36px; padding: 0 16px; border-radius: 8px; border: 1px solid var(--line);
          background: var(--surface); color: var(--text); font-size: 12.5px; font-weight: 650;
          display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
          transition: transform 90ms ease-out, background-color 140ms ease-out;
        }
        .pip-btn:active { transform: scale(0.96); }
        .pip-btn.primary { background: var(--accent-strong); border-color: var(--accent-strong); color: #ffffff; }
        .pip-btn.pause { background: var(--surface-2); border-color: var(--line); color: var(--text); }
        [hidden] { display: none !important; }
      `;
      doc.head.appendChild(style);

      doc.body.innerHTML = `
        <div class="pip-top">
          <div class="pip-status"><span class="pip-dot" id="dot"></span><span id="phase">FOCUS</span></div>
          <div class="pip-top-right">
            <span class="pip-pct" id="pct"></span>
            <button type="button" class="pip-return" id="retBtn" title="Return to Focus tab">Focus tab ↗</button>
          </div>
        </div>
        <div class="pip-center">
          <div class="pip-clock" id="clock">00:00</div>
          <div class="pip-task" id="task">Deep focus</div>
          <div class="pip-bar" id="barWrap"><div class="pip-bar-fill" id="barFill"></div></div>
        </div>
        <div class="pip-actions">
          <button type="button" class="pip-btn primary" id="toggleBtn"></button>
          <button type="button" class="pip-btn" id="secBtn" hidden></button>
        </div>
      `;

      const syncTheme = () => {
        const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        doc.documentElement.dataset.theme = theme;
      };
      syncTheme();
      const themeObs = new MutationObserver(syncTheme);
      themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

      const toggleBtn = doc.getElementById('toggleBtn');
      const secBtn = doc.getElementById('secBtn');
      const retBtn = doc.getElementById('retBtn');

      toggleBtn?.addEventListener('click', () => toggle());
      secBtn?.addEventListener('click', () => {
        if (runtimeRef.current.phase === 'break') skipBreak();
        else completeEarly();
      });
      retBtn?.addEventListener('click', () => {
        try { window.focus(); } catch { /* ignore */ }
        navigate('/timer');
      });
      const onPipKey = (e: KeyboardEvent) => {
        if (e.code === 'Space') {
          e.preventDefault();
          toggle();
        }
      };
      pipWin.addEventListener('keydown', onPipKey);

      const updatePip = () => {
        if (pipWin.closed) return;
        const r = runtimeRef.current;
        const sec = r.mode === 'pomodoro' ? Math.max(0, r.targetSeconds - r.elapsedSeconds) : r.elapsedSeconds;
        const pct = r.mode === 'pomodoro' && r.targetSeconds > 0 ? Math.min(100, Math.round((r.elapsedSeconds / r.targetSeconds) * 100)) : 0;

        const clockEl = doc.getElementById('clock');
        const phaseEl = doc.getElementById('phase');
        const taskEl = doc.getElementById('task');
        const dotEl = doc.getElementById('dot');
        const pctEl = doc.getElementById('pct');
        const barWrap = doc.getElementById('barWrap');
        const barFill = doc.getElementById('barFill');

        if (clockEl) clockEl.textContent = fmtClock(sec);
        if (phaseEl) phaseEl.textContent = r.mode === 'stopwatch' ? 'STOPWATCH' : r.phase === 'break' ? 'BREAK' : 'FOCUS';
        if (taskEl) taskEl.textContent = r.taskName || 'Deep focus';
        if (dotEl) dotEl.classList.toggle('running', r.isRunning);
        if (pctEl) pctEl.textContent = r.mode === 'pomodoro' ? `${pct}%` : '';
        if (barWrap) (barWrap as HTMLElement).hidden = r.mode !== 'pomodoro';
        if (barFill) (barFill as HTMLElement).style.width = `${pct}%`;

        if (toggleBtn) {
          toggleBtn.className = `pip-btn ${r.isRunning ? 'pause' : 'primary'}`;
          toggleBtn.textContent = r.isRunning ? 'Pause' : r.elapsedSeconds > 0 ? 'Resume' : 'Start';
        }
        if (secBtn) {
          if (r.phase === 'break') {
            (secBtn as HTMLElement).hidden = false;
            secBtn.textContent = 'Skip break';
          } else if (r.elapsedSeconds >= MIN_LOGGABLE_SECONDS && r.phase === 'focus') {
            (secBtn as HTMLElement).hidden = false;
            secBtn.textContent = 'Finish';
          } else {
            (secBtn as HTMLElement).hidden = true;
          }
        }
      };

      updatePip();
      const iv = window.setInterval(() => {
        if (pipWin.closed) {
          window.clearInterval(iv);
          return;
        }
        updatePip();
      }, 250);

      pipWin.addEventListener('pagehide', () => {
        window.clearInterval(iv);
        themeObs.disconnect();
        pipWin.removeEventListener('keydown', onPipKey);
        if (pipWinRef.current === pipWin) pipWinRef.current = null;
      });
    } catch {
      setMiniOpen(true);
    }
  }, [toggle, completeEarly, skipBreak]);

  const displaySeconds =
    runtime.mode === 'pomodoro' ? Math.max(0, runtime.targetSeconds - runtime.elapsedSeconds) : runtime.elapsedSeconds;

  const value = useMemo<FocusTimerCtx>(
    () => ({
      settings,
      updateTimerSettings,
      phase: runtime.phase,
      mode: runtime.mode,
      isRunning: runtime.isRunning,
      displaySeconds,
      elapsedSeconds: runtime.elapsedSeconds,
      targetSeconds: runtime.targetSeconds,
      taskName: runtime.taskName,
      setTaskName,
      completedPomodoros: runtime.completedPomodoros,
      loadingSoundscape,
      miniOpen,
      setMiniOpen,
      start,
      pause,
      toggle,
      reset,
      completeEarly,
      skipBreak,
      openPiP,
    }),
    [
      settings,
      updateTimerSettings,
      runtime,
      displaySeconds,
      loadingSoundscape,
      miniOpen,
      setTaskName,
      start,
      pause,
      toggle,
      reset,
      completeEarly,
      skipBreak,
      openPiP,
    ],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {miniOpen && (
        <div className="focus-mini-player" role="region" aria-label="Floating Focus Timer">
          <div className="mini-head">
            <span className="mini-phase">
              <span className={`mini-dot ${runtime.isRunning ? 'running' : ''}`} aria-hidden="true" />
              {runtime.mode === 'stopwatch' ? 'STOPWATCH' : runtime.phase === 'break' ? 'BREAK' : 'FOCUS'}
            </span>
            <div className="mini-head-actions">
              <button className="mini-icon-btn" onClick={() => navigate('/timer')} title="Open Focus room" aria-label="Open Focus room">
                <Icon name="expand" size={13} />
              </button>
              <button className="mini-icon-btn" onClick={() => setMiniOpen(false)} title="Close mini player" aria-label="Close mini player">
                <Icon name="close" size={13} />
              </button>
            </div>
          </div>
          <div className="mini-body">
            <div className="mini-copy">
              <b>{fmtClock(displaySeconds)}</b>
              <small>{runtime.taskName || 'Deep focus'}</small>
            </div>
            <button
              className={`mini-control ${runtime.isRunning ? 'running' : ''}`}
              onClick={toggle}
              aria-label={runtime.isRunning ? 'Pause' : 'Start'}
            >
              <Icon name={runtime.isRunning ? 'pause' : 'play'} size={15} />
            </button>
          </div>
          {runtime.mode === 'pomodoro' && runtime.targetSeconds > 0 && (
            <div className="mini-progress" aria-hidden="true">
              <div style={{ width: `${Math.min(100, Math.round((runtime.elapsedSeconds / runtime.targetSeconds) * 100))}%` }} />
            </div>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useFocusTimer(): FocusTimerCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFocusTimer must be used within FocusTimerProvider');
  return ctx;
}
