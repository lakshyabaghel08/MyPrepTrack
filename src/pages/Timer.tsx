import React, { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, fmtClock, fmtDuration, startOfWeek, todayKey, WEEKDAY_LABELS } from '../lib/date';
import { composeManualStartedAt } from '../lib/studyLog';
import { focusMinutesByApplicationDay, forestLevelForMinutes } from '../store/selectors';
import { useStore } from '../store/store';
import { Bar, Card, CardHead, Confirm, Field, Modal, Seg } from '../ui/components';
import { CircularClock, FlipClock } from '../ui/FlipClock';
import { FocusAtmosphere } from '../ui/focusAtmosphere';
import { MIN_LOGGABLE_SECONDS, useFocusTimer, type AtmosphereChoice } from '../ui/focusTimer';
import { Icon } from '../ui/icons';
import { navigate } from '../ui/router';
import { SOUNDSCAPE_LABELS, soundEngine, type SoundscapeId } from '../ui/soundEngine';
import { useToast } from '../ui/toast';

const FOCUS_PRESETS = [25, 30, 45, 50, 90];
const MINDFUL_INTERVALS = [5, 10, 15, 20, 30];

const ATMOSPHERE_OPTIONS: Array<{ value: AtmosphereChoice; label: string }> = [
  { value: 'woodland', label: 'Woodland' },
  { value: 'night', label: 'Night Sky' },
  { value: 'rainfall', label: 'Rain' },
  { value: 'fireside', label: 'Fireside' },
  { value: 'ocean', label: 'Ocean' },
  { value: 'lotr', label: 'Shire' },
];

export function Timer() {
  const { db, logManualStudy } = useStore();
  const timer = useFocusTimer();
  const { push } = useToast();
  const stageRef = useRef<HTMLDivElement>(null);
  const nativeFsRef = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [manualDate, setManualDate] = useState(todayKey());
  const [manualTime, setManualTime] = useState('');
  const [manualMins, setManualMins] = useState('45');
  const [manualTask, setManualTask] = useState('');

  // Draft strings let the user backspace numeric duration fields freely before clamping on blur
  const [focusDraft, setFocusDraft] = useState(String(timer.settings.focusMinutes));
  const [breakDraft, setBreakDraft] = useState(String(timer.settings.breakMinutes));
  const [longBreakDraft, setLongBreakDraft] = useState(String(timer.settings.longBreakMinutes));

  useEffect(() => { setFocusDraft(String(timer.settings.focusMinutes)); }, [timer.settings.focusMinutes]);
  useEffect(() => { setBreakDraft(String(timer.settings.breakMinutes)); }, [timer.settings.breakMinutes]);
  useEffect(() => { setLongBreakDraft(String(timer.settings.longBreakMinutes)); }, [timer.settings.longBreakMinutes]);

  useEffect(() => {
    const onFs = () => {
      if (document.fullscreenElement) {
        nativeFsRef.current = true;
        setFullscreen(true);
      } else if (nativeFsRef.current) {
        nativeFsRef.current = false;
        setFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('focus-fs-lock', fullscreen);
    return () => { document.documentElement.classList.remove('focus-fs-lock'); };
  }, [fullscreen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fullscreen && !document.fullscreenElement) {
        e.preventDefault();
        setFullscreen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (e.code === 'Space') {
        e.preventDefault();
        timer.toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [timer, fullscreen]);

  const enterFullscreen = async () => {
    if (fullscreen) {
      nativeFsRef.current = false;
      setFullscreen(false);
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      return;
    }
    setFullscreen(true);
    if (!stageRef.current?.requestFullscreen) return;
    try {
      await stageRef.current.requestFullscreen();
      if (document.fullscreenElement === stageRef.current) {
        nativeFsRef.current = true;
      }
    } catch {
      nativeFsRef.current = false;
    }
  };

  const today = todayKey();
  const dayMap = useMemo(() => focusMinutesByApplicationDay(db), [db]);
  const todayMinutes = dayMap.get(today) ?? 0;
  const targetMinutes = Math.max(1, db.settings.dailyTargetMinutes || 480);
  const targetPct = Math.min(100, Math.round((todayMinutes / targetMinutes) * 100));
  const level = useMemo(() => forestLevelForMinutes(todayMinutes), [todayMinutes]);

  const todaySessions = useMemo(
    () => db.focusSessions.filter((s) => s.completed && s.sessionType === 'focus' && s.startedAt.slice(0, 10) === today).length,
    [db.focusSessions, today],
  );

  const weekDays = useMemo(() => {
    const start = startOfWeek(today);
    return Array.from({ length: 7 }, (_, i) => {
      const key = addDays(start, i);
      return {
        key,
        label: WEEKDAY_LABELS[i],
        minutes: dayMap.get(key) ?? 0,
        isToday: key === today,
        isFuture: key > today,
      };
    });
  }, [dayMap, today]);

  const weekMax = Math.max(1, ...weekDays.map((d) => d.minutes));
  const weekTotal = weekDays.filter((d) => !d.isFuture).reduce((sum, d) => sum + d.minutes, 0);
  const recent = useMemo(() => db.focusSessions.slice().reverse().slice(0, 8), [db.focusSessions]);

  const pct =
    timer.mode === 'pomodoro' && timer.targetSeconds > 0
      ? Math.min(100, Math.round((timer.elapsedSeconds / timer.targetSeconds) * 100))
      : 0;

  const requestReset = () => {
    if (timer.phase === 'focus' && timer.elapsedSeconds >= MIN_LOGGABLE_SECONDS) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      setFullscreen(false);
      setConfirmReset(true);
      return;
    }
    timer.reset();
  };

  const commitDurationDraft = (raw: string, fallback: number, min: number, max: number, key: 'focusMinutes' | 'breakMinutes' | 'longBreakMinutes', resetDraft: (v: string) => void) => {
    const num = Number(raw.trim());
    const clamped = raw.trim() === '' || !Number.isFinite(num) ? fallback : Math.max(min, Math.min(max, Math.round(num)));
    resetDraft(String(clamped));
    timer.updateTimerSettings({ [key]: clamped });
  };

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const res = logManualStudy({
      date: manualDate,
      time: manualTime || null,
      durationMinutes: Number(manualMins),
      taskName: manualTask || 'Manual study session',
    });
    if (!res.ok) {
      push(res.error || 'Could not log study.', 'bad');
      return;
    }
    push('Study session logged', 'ok');
    setManualOpen(false);
    setManualTask('');
  };

  const envClass =
    timer.settings.atmosphere === 'night'
      ? 'environment-night'
      : timer.settings.atmosphere === 'rainfall'
        ? 'environment-rain'
        : timer.settings.atmosphere === 'fireside'
          ? 'environment-fireside'
          : timer.settings.atmosphere === 'ocean'
            ? 'environment-ocean'
            : timer.settings.atmosphere === 'lotr'
              ? 'environment-shire'
              : 'environment-woodland';

  const phaseWord =
    timer.mode === 'stopwatch'
      ? 'STOPWATCH'
      : timer.phase === 'break'
        ? 'BREAK'
        : 'FOCUS';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Focus</h1>
          <div className="sub">
            {level.name} · {fmtDuration(todayMinutes)} today · {db.forest.livingTrees} living trees
          </div>
        </div>
        <div className="page-actions">
          <button className="btn sm" onClick={() => setManualOpen(true)}>
            <Icon name="plus" size={14} /> Log study
          </button>
          <button className="btn sm ghost" onClick={() => navigate('/forest')}>
            Forest canopy →
          </button>
        </div>
      </div>

      {/* Self-contained focus stage (atmosphere & Night Sky stay local to this room) */}
      <section className={`focus-workspace ${envClass} ${fullscreen ? 'fullscreen' : ''}`} ref={stageRef}>
        <FocusAtmosphere kind={timer.settings.atmosphere} />

        {fullscreen ? (
          <div className="focus-stage-inner">
            <div className="focus-stage-top">
              <Seg
                options={[
                  { value: 'pomodoro', label: 'Pomodoro' },
                  { value: 'stopwatch', label: 'Stopwatch' },
                ]}
                value={timer.mode}
                onChange={(mode) => timer.updateTimerSettings({ mode })}
              />
              <span className="focus-phase">{phaseWord}</span>
              <div className="row" style={{ justifySelf: 'end', gap: 6 }}>
                <span className="focus-sound-state">
                  <Icon name={timer.settings.soundEnabled ? 'volume' : 'volumeOff'} size={14} />
                  <span className="hide-sm">
                    {timer.settings.soundEnabled ? SOUNDSCAPE_LABELS[timer.settings.soundscape].label : 'Sound off'}
                  </span>
                </span>
                <button className="btn sm" onClick={() => void enterFullscreen()} aria-label="Exit fullscreen">
                  Exit
                </button>
              </div>
            </div>

            <button className="focus-clock-stage" onClick={timer.toggle} title="Click or press Space to start/pause">
              <div className="focus-clock-holder">
                {timer.settings.timerDisplay === 'flip' ? (
                  <FlipClock totalSeconds={timer.displaySeconds} label={fmtClock(timer.displaySeconds)} />
                ) : (
                  <CircularClock totalSeconds={timer.displaySeconds} maxSeconds={timer.targetSeconds} phase={timer.phase} />
                )}
              </div>
              {timer.taskName && <div className="focus-fs-task">{timer.taskName}</div>}
              <div className="focus-fs-hint">
                {timer.isRunning ? 'Click clock or press Space to pause' : 'Click clock or press Space to start'} · Esc to exit
              </div>
            </button>

            <div className="focus-controls">
              <button className={`btn primary focus-primary ${timer.isRunning ? 'pause' : ''}`} onClick={timer.toggle}>
                {timer.isRunning ? 'Pause' : timer.elapsedSeconds > 0 ? 'Resume' : timer.phase === 'focus' ? 'Start Focus' : 'Start Break'}
              </button>
              {timer.elapsedSeconds >= MIN_LOGGABLE_SECONDS && timer.phase === 'focus' && (
                <button className="btn ghost" onClick={timer.completeEarly}>
                  Finish &amp; log
                </button>
              )}
              {timer.phase === 'break' && (
                <button className="btn ghost" onClick={timer.skipBreak}>
                  Skip break
                </button>
              )}
              <button className="btn ghost" onClick={requestReset} disabled={timer.elapsedSeconds === 0 && !timer.isRunning}>
                Reset
              </button>
            </div>
          </div>
        ) : (
          <div className="focus-stage-inner">
            <div className="focus-stage-top">
              <Seg
                options={[
                  { value: 'pomodoro', label: 'Pomodoro' },
                  { value: 'stopwatch', label: 'Stopwatch' },
                ]}
                value={timer.mode}
                onChange={(mode) => timer.updateTimerSettings({ mode })}
              />
              <span className="focus-phase">{phaseWord}</span>
              <div className="row" style={{ justifySelf: 'end', gap: 6 }}>
                <span className="focus-sound-state">
                  <Icon name={timer.settings.soundEnabled ? 'volume' : 'volumeOff'} size={14} />
                  <span>
                    {timer.loadingSoundscape
                      ? `Loading ${SOUNDSCAPE_LABELS[timer.loadingSoundscape].label}…`
                      : timer.settings.soundEnabled
                        ? SOUNDSCAPE_LABELS[timer.settings.soundscape].label
                        : 'Sound off'}
                  </span>
                </span>
                <button className="icon-btn" onClick={() => void timer.openPiP()} title="Floating mini player" aria-label="Floating mini player">
                  <Icon name="pip" size={15} />
                </button>
                <button className="icon-btn" onClick={() => void enterFullscreen()} title="Distraction-free fullscreen" aria-label="Fullscreen">
                  <Icon name="expand" size={15} />
                </button>
              </div>
            </div>

            <div className="focus-clock-holder">
              {timer.settings.timerDisplay === 'flip' ? (
                <FlipClock totalSeconds={timer.displaySeconds} label={fmtClock(timer.displaySeconds)} />
              ) : (
                <CircularClock totalSeconds={timer.displaySeconds} maxSeconds={timer.targetSeconds} phase={timer.phase} />
              )}
            </div>

            <p className="focus-clock-caption">
              {timer.mode === 'pomodoro'
                ? timer.phase === 'focus'
                  ? timer.isRunning
                    ? `Session in progress · Plants ${Math.max(1, Math.ceil(timer.settings.focusMinutes / 10))} tree(s) on completion`
                    : `Ready when you are · Plants ${Math.max(1, Math.ceil(timer.settings.focusMinutes / 10))} tree(s)`
                  : 'A deliberate pause before the next block'
                : 'Stopwatch mode — finish & log whenever you stop'}
            </p>

            {timer.mode === 'pomodoro' && (
              <div className="focus-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${pct}%` }} />
              </div>
            )}

            <div className="focus-current-work">
              <input
                aria-label="What are you focusing on? (optional)"
                enterKeyHint="done"
                value={timer.taskName}
                onChange={(e) => timer.setTaskName(e.target.value)}
                placeholder="What are you focusing on? (e.g. MPPSC Polity PYQs or Geography notes)"
              />
            </div>

            <div className="focus-controls">
              <button className={`btn primary focus-primary ${timer.isRunning ? 'pause' : ''}`} onClick={timer.toggle}>
                {timer.isRunning ? 'Pause' : timer.elapsedSeconds > 0 ? 'Resume' : timer.phase === 'focus' ? 'Start Focus' : 'Start Break'}
              </button>
              {timer.elapsedSeconds >= MIN_LOGGABLE_SECONDS && timer.phase === 'focus' && (
                <button className="btn ghost" onClick={timer.completeEarly}>
                  Finish &amp; log
                </button>
              )}
              {timer.phase === 'break' && (
                <button className="btn ghost" onClick={timer.skipBreak}>
                  Skip break
                </button>
              )}
              <button className="btn ghost" onClick={requestReset} disabled={timer.elapsedSeconds === 0 && !timer.isRunning}>
                Reset
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Today & Week summary metrics */}
      <div className="grid cols-2 timer-metrics">
        <Card className="card-pad">
          <CardHead title="Today's Focus" hint={`${targetPct}% of daily target`} right={<button className="btn xs ghost" onClick={() => navigate('/forest')}>Canopy</button>} />
          <div className="focus-today">
            <div className="focus-total">
              <b>{fmtDuration(todayMinutes)}</b>
              <span>of {fmtDuration(targetMinutes)} target</span>
            </div>
            <Bar value={targetPct} tone="ok" />
            <div className="focus-today-stats">
              <span>
                <b>{todaySessions}</b>
                <small>session{todaySessions === 1 ? '' : 's'}</small>
              </span>
              <span>
                <b>{db.forest.livingTrees}</b>
                <small>living trees</small>
              </span>
              <span>
                <b>{db.forest.streakDays}d</b>
                <small>streak</small>
              </span>
            </div>
          </div>
        </Card>

        <Card className="card-pad">
          <CardHead title="This Week" hint={`${fmtDuration(weekTotal)} logged`} right={<button className="btn xs ghost" onClick={() => navigate('/hours')}>Study hours</button>} />
          <div className="week-chart">
            {weekDays.map((d) => {
              const barPct = d.minutes > 0 ? Math.max(6, Math.round((d.minutes / weekMax) * 100)) : 0;
              const hours = Math.round((d.minutes / 60) * 10) / 10;
              return (
                <div key={d.key} className={`week-day ${d.isToday ? 'is-today' : ''} ${d.minutes === 0 ? 'is-empty' : ''}`} title={`${d.label} (${d.key}): ${fmtDuration(d.minutes)}`}>
                  <span className="week-value">{hours ? `${hours}h` : '—'}</span>
                  <span className="week-track">
                    <span className="week-fill" style={{ height: `${barPct}%` }} />
                  </span>
                  <span className="week-label">{d.label}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Support Row: Timer & Sound + Recent Sessions */}
      <div className="grid cols-2 timer-support">
        <Card className="card-pad">
          <CardHead title="Timer & Sound" hint="Clock face, atmosphere & audio" />
          <div className="focus-settings-groups">
            <div className="timer-setting">
              <span className="setting-label">Clock face</span>
              <Seg
                options={[
                  { value: 'flip', label: 'Flip Clock' },
                  { value: 'circular', label: 'Progress Ring' },
                ]}
                value={timer.settings.timerDisplay}
                onChange={(timerDisplay) => timer.updateTimerSettings({ timerDisplay })}
              />
            </div>

            {timer.mode === 'pomodoro' && (
              <div className="timer-setting">
                <span className="setting-label">Focus length</span>
                <div className="seg">
                  {FOCUS_PRESETS.map((m) => (
                    <button
                      key={m}
                      className={timer.settings.focusMinutes === m ? 'active' : ''}
                      onClick={() => timer.updateTimerSettings({ focusMinutes: m })}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="timer-sound-row">
              <Field label="Atmosphere">
                <select
                  className="input input-sm"
                  value={timer.settings.atmosphere}
                  onChange={(e) => timer.updateTimerSettings({ atmosphere: e.target.value as AtmosphereChoice })}
                >
                  {ATMOSPHERE_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ambient soundscape">
                <select
                  className="input input-sm"
                  value={timer.settings.soundscape}
                  onChange={(e) => timer.updateTimerSettings({ soundscape: e.target.value as SoundscapeId })}
                >
                  {(Object.keys(SOUNDSCAPE_LABELS) as SoundscapeId[]).map((id) => (
                    <option key={id} value={id}>
                      {SOUNDSCAPE_LABELS[id].label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <label className="setting-switch">
              <input
                type="checkbox"
                checked={timer.settings.soundEnabled}
                onChange={(e) => timer.updateTimerSettings({ soundEnabled: e.target.checked })}
              />
              Play ambient audio while focusing
            </label>

            <details className="focus-prefs">
              <summary>Custom durations, volume &amp; bell preferences</summary>
              <div className="stack" style={{ marginTop: 12 }}>
                {timer.mode === 'pomodoro' && (
                  <div className="settings-inline">
                    <Field label="Focus (min)">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={180}
                        className="input input-sm"
                        value={focusDraft}
                        onChange={(e) => setFocusDraft(e.target.value)}
                        onBlur={() => commitDurationDraft(focusDraft, timer.settings.focusMinutes, 1, 180, 'focusMinutes', setFocusDraft)}
                      />
                    </Field>
                    <Field label="Break (min)">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={60}
                        className="input input-sm"
                        value={breakDraft}
                        onChange={(e) => setBreakDraft(e.target.value)}
                        onBlur={() => commitDurationDraft(breakDraft, timer.settings.breakMinutes, 1, 60, 'breakMinutes', setBreakDraft)}
                      />
                    </Field>
                    <Field label="Long break">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={60}
                        className="input input-sm"
                        value={longBreakDraft}
                        onChange={(e) => setLongBreakDraft(e.target.value)}
                        onBlur={() => commitDurationDraft(longBreakDraft, timer.settings.longBreakMinutes, 1, 60, 'longBreakMinutes', setLongBreakDraft)}
                      />
                    </Field>
                  </div>
                )}

                <div className="row" style={{ gap: 10 }}>
                  <span className="tiny muted">Volume</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    className="focus-volume grow"
                    value={timer.settings.volume}
                    onChange={(e) => timer.updateTimerSettings({ volume: Number(e.target.value) })}
                  />
                  <span className="tiny mono">{timer.settings.volume}%</span>
                  <button
                    className="btn xs"
                    onClick={() => {
                      push(`Caching ${SOUNDSCAPE_LABELS[timer.settings.soundscape].label} for offline…`, 'info');
                      void soundEngine.cacheSoundscapeOffline(timer.settings.soundscape).then((n) => {
                        push(`Cached ${n} audio track(s) for offline playback`, 'ok');
                      });
                    }}
                  >
                    Save offline
                  </button>
                </div>

                <div className="row wrap" style={{ gap: 14 }}>
                  <label className="setting-switch">
                    <input
                      type="checkbox"
                      checked={timer.settings.breaksEnabled}
                      onChange={(e) => timer.updateTimerSettings({ breaksEnabled: e.target.checked })}
                    />
                    Auto breaks
                  </label>
                  <label className="setting-switch">
                    <input
                      type="checkbox"
                      checked={timer.settings.mindfulnessEnabled}
                      onChange={(e) => timer.updateTimerSettings({ mindfulnessEnabled: e.target.checked })}
                    />
                    Mindfulness bell every
                  </label>
                  <select
                    className="input input-sm"
                    style={{ width: 96 }}
                    value={timer.settings.mindfulnessInterval}
                    onChange={(e) => timer.updateTimerSettings({ mindfulnessInterval: Number(e.target.value) })}
                  >
                    {MINDFUL_INTERVALS.map((m) => (
                      <option key={m} value={m}>
                        {m} min
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </details>
          </div>
        </Card>

        <Card className="card-pad">
          <CardHead title="Recent Focus Sessions" hint={`${db.focusSessions.length} total logged`} right={<button className="btn xs ghost" onClick={() => navigate('/hours')}>All hours</button>} />
          <div className="recent-session-list">
            {recent.length === 0 ? (
              <div className="empty" style={{ padding: 24 }}>
                <div className="small">No focus blocks logged yet. Start a block above to record your first session.</div>
              </div>
            ) : (
              recent.map((s) => (
                <div key={s.id} className="recent-session-row">
                  <span className={`session-kind ${s.sessionType === 'break' ? 'break' : ''}`}>
                    <Icon name={s.sessionType === 'break' ? 'forest' : 'timer'} size={14} />
                  </span>
                  <span className="session-main">
                    <b>{s.taskName}</b>
                    <small>{new Date(s.startedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
                  </span>
                  <span className="mono small">{fmtDuration(s.durationMinutes)}</span>
                  <span className={`session-status ${s.completed ? 'complete' : ''}`}>{s.completed ? 'Completed' : 'Partial'}</span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Confirm
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          timer.reset();
          push('Timer reset without saving', 'info');
        }}
        title="Discard active focus time?"
        body={`You have ${fmtDuration(Math.round(timer.elapsedSeconds / 60))} on the clock. Resetting now discards this block unless you use "Finish & log" first.`}
        confirmLabel="Discard block"
        tone="warn"
      />

      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Log study manually"
        footer={
          <>
            <button className="btn ghost" onClick={() => setManualOpen(false)}>Cancel</button>
            <button className="btn primary" onClick={submitManual}>Save log</button>
          </>
        }
      >
        <form onSubmit={submitManual} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <Field label="Study day (4 AM boundary)">
              <input type="date" className="input" value={manualDate} onChange={(e) => setManualDate(e.target.value)} />
            </Field>
            <Field label="Start time (optional)">
              <input type="time" className="input" value={manualTime} onChange={(e) => setManualTime(e.target.value)} />
            </Field>
            <Field label="Duration (minutes)">
              <input type="number" inputMode="numeric" min={1} max={1440} className="input" value={manualMins} onChange={(e) => setManualMins(e.target.value)} />
            </Field>
            <Field label="Task / Topic">
              <input className="input" value={manualTask} onChange={(e) => setManualTask(e.target.value)} placeholder="e.g. Geography Paper II" />
            </Field>
          </div>
          <div className="tiny muted">Preview timestamp: {new Date(composeManualStartedAt(manualDate, manualTime || null)).toLocaleString('en-IN')}</div>
        </form>
      </Modal>
    </>
  );
}
