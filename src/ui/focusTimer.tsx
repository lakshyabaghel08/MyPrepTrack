import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fmtClock } from '../lib/date';
import { uid } from '../lib/id';
import { useStore } from '../store/store';
import { useToast } from './toast';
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

  const openPiP = useCallback(async () => {
    const docPip = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<Window> } })
      .documentPictureInPicture;
    if (!docPip) {
      setMiniOpen(true);
      return;
    }
    try {
      const pipWin = await docPip.requestWindow({ width: 300, height: 220 });
      pipWin.document.body.innerHTML = `
        <div style="margin:0;height:100dvh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#0d111a;color:#eef2fa;text-align:center;">
          <div>
            <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#829dff;font-weight:700" id="phase"></div>
            <div style="font-size:46px;font-weight:800;font-variant-numeric:tabular-nums;margin:8px 0" id="clock"></div>
            <div style="font-size:12px;color:#aab4d4" id="task"></div>
          </div>
        </div>
      `;
      const updatePip = () => {
        if (pipWin.closed) return;
        const r = runtimeRef.current;
        const sec = r.mode === 'pomodoro' ? Math.max(0, r.targetSeconds - r.elapsedSeconds) : r.elapsedSeconds;
        const clockEl = pipWin.document.getElementById('clock');
        const phaseEl = pipWin.document.getElementById('phase');
        const taskEl = pipWin.document.getElementById('task');
        if (clockEl) clockEl.textContent = fmtClock(sec);
        if (phaseEl) phaseEl.textContent = r.phase === 'break' ? 'Break' : 'Focus';
        if (taskEl) taskEl.textContent = r.taskName || 'Deep focus';
      };
      updatePip();
      const iv = window.setInterval(() => {
        if (pipWin.closed) { window.clearInterval(iv); return; }
        updatePip();
      }, 400);
    } catch {
      setMiniOpen(true);
    }
  }, []);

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
        <div className="focus-mini-player">
          <button className="mini-close" onClick={() => setMiniOpen(false)} aria-label="Close mini player">
            ✕
          </button>
          <div>
            <span>{runtime.phase === 'break' ? 'BREAK' : 'FOCUS'}</span>
            <b>{fmtClock(displaySeconds)}</b>
            <small>{runtime.taskName || 'Deep focus'}</small>
          </div>
          <button className="mini-control" onClick={toggle} aria-label={runtime.isRunning ? 'Pause' : 'Start'}>
            {runtime.isRunning ? '❚❚' : '▶'}
          </button>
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
