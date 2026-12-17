import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fmtClock, fmtDuration, todayKey } from '../lib/date';
import { composeManualStartedAt } from '../lib/studyLog';
import { syncThemeToEnvironment } from '../lib/theme';
import { forestLevelForMinutes, focusMinutesByApplicationDay } from '../store/selectors';
import { useStore } from '../store/store';
import { Card, CardHead, Field, Modal, Seg } from '../ui/components';
import { CircularClock, FlipClock } from '../ui/FlipClock';
import { FocusAtmosphere } from '../ui/focusAtmosphere';
import { MIN_LOGGABLE_SECONDS, useFocusTimer, type AtmosphereChoice } from '../ui/focusTimer';
import { navigate } from '../ui/router';
import { SOUNDSCAPE_LABELS, soundEngine, type SoundscapeId } from '../ui/soundEngine';
import { useToast } from '../ui/toast';

const FOCUS_PRESETS = [25, 30, 45, 50, 90];
const MINDFUL_INTERVALS = [5, 10, 15, 20, 30];

export function Timer() {
  const { db, updateSettings, logManualStudy } = useStore();
  const timer = useFocusTimer();
  const { push } = useToast();
  const stageRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDate, setManualDate] = useState(todayKey());
  const [manualTime, setManualTime] = useState('');
  const [manualMins, setManualMins] = useState('45');
  const [manualTask, setManualTask] = useState('');

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Spacebar toggles Start/Pause when not typing in an input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if (e.code === 'Space') {
        e.preventDefault();
        timer.toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [timer]);

  const enterFullscreen = async () => {
    if (!stageRef.current) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    try {
      await stageRef.current.requestFullscreen();
    } catch {
      setFullscreen((v) => !v);
    }
  };

  const today = todayKey();
  const todayMinutes = useMemo(() => focusMinutesByApplicationDay(db).get(today) ?? 0, [db, today]);
  const level = useMemo(() => forestLevelForMinutes(todayMinutes), [todayMinutes]);
  const recent = useMemo(() => db.focusSessions.slice().reverse().slice(0, 8), [db.focusSessions]);
  const pct = timer.mode === 'pomodoro' && timer.targetSeconds > 0
    ? Math.min(100, Math.round((timer.elapsedSeconds / timer.targetSeconds) * 100))
    : 0;

  const setAtmosphere = (atmosphere: AtmosphereChoice) => {
    timer.updateTimerSettings({ atmosphere });
    if (atmosphere === 'woodland' || atmosphere === 'night' || atmosphere === 'rainfall') {
      syncThemeToEnvironment(atmosphere === 'rainfall' ? 'rain' : atmosphere, updateSettings);
    } else {
      syncThemeToEnvironment(atmosphere, updateSettings);
    }
  };

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const res = logManualStudy({
      date: manualDate,
      time: manualTime || null,
      durationMinutes: Number(manualMins),
      taskName: manualTask || 'Manual study session',
    });
    if (!res.ok) { push(res.error || 'Could not log study.', 'bad'); return; }
    push('Study session logged', 'ok');
    setManualOpen(false);
    setManualTask('');
  };

  const envClass =
    timer.settings.atmosphere === 'night'
      ? 'environment-night'
      : timer.settings.atmosphere === 'rainfall'
        ? 'environment-rain'
        : 'environment-woodland';

  return (
    <div className={`focus-workspace ${envClass} ${fullscreen ? 'fullscreen' : ''}`} ref={stageRef}>
      <FocusAtmosphere kind={timer.settings.atmosphere} />

      {fullscreen ? (
        <button className="focus-clock-stage" onClick={timer.toggle} title="Click to start / pause · Esc to exit">
          <div>
            {timer.settings.timerDisplay === 'flip' ? (
              <FlipClock totalSeconds={timer.displaySeconds} label={fmtClock(timer.displaySeconds)} />
            ) : (
              <CircularClock totalSeconds={timer.displaySeconds} maxSeconds={timer.targetSeconds} phase={timer.phase} />
            )}
            <div className="tiny muted" style={{ marginTop: 18, textAlign: 'center' }}>
              {timer.isRunning ? 'Running — click or Space to pause' : 'Paused — click or Space to resume'} · Esc to exit fullscreen
            </div>
          </div>
        </button>
      ) : (
        <>
          <div className="page-head focus-page-head">
            <div>
              <h1>Focus Sanctuary</h1>
              <div className="sub">
                {level.icon} {level.name} · {fmtDuration(todayMinutes)} today · {db.forest.livingTrees} living trees
              </div>
            </div>
            <div className="page-actions">
              <button className="btn" onClick={() => navigate('/forest')}>🌲 Forest Canopy</button>
              <button className="btn" onClick={() => setManualOpen(true)}>+ Log study manually</button>
              <button className="btn" onClick={() => void timer.openPiP()}>⧉ Mini Player</button>
              <button className="btn" onClick={() => void enterFullscreen()}>⛶ Fullscreen</button>
            </div>
          </div>

          <div className="focus-stage">
            <div className="focus-stage-top">
              <Seg
                options={[
                  { value: 'pomodoro', label: 'Pomodoro' },
                  { value: 'stopwatch', label: 'Stopwatch' },
                ]}
                value={timer.mode}
                onChange={(mode) => timer.updateTimerSettings({ mode })}
              />
              <span className="focus-phase">{timer.phase === 'break' ? 'RESTING BREAK' : 'DEEP FOCUS'}</span>
              <span className="focus-sound-state">
                {timer.loadingSoundscape
                  ? `Loading ${SOUNDSCAPE_LABELS[timer.loadingSoundscape].label}…`
                  : timer.settings.soundEnabled
                    ? `${SOUNDSCAPE_LABELS[timer.settings.soundscape].icon} ${SOUNDSCAPE_LABELS[timer.settings.soundscape].label}`
                    : 'Sound off'}
              </span>
            </div>

            {timer.settings.timerDisplay === 'flip' ? (
              <FlipClock totalSeconds={timer.displaySeconds} label={fmtClock(timer.displaySeconds)} />
            ) : (
              <div style={{ margin: '34px 0 12px' }}>
                <CircularClock totalSeconds={timer.displaySeconds} maxSeconds={timer.targetSeconds} phase={timer.phase} />
              </div>
            )}

            <div className="focus-clock-caption">
              {timer.mode === 'pomodoro'
                ? timer.phase === 'focus'
                  ? `Plants ${Math.max(1, Math.ceil(timer.settings.focusMinutes / 10))} tree(s) on completion · Press Space to ${timer.isRunning ? 'pause' : 'start'}`
                  : 'Take a breath — break time'
                : 'Stopwatch mode — completes whenever you save'}
            </div>

            {timer.mode === 'pomodoro' && (
              <div className="focus-progress">
                <div style={{ width: `${pct}%` }} />
              </div>
            )}

            <div className="focus-current-work">
              <label>
                Current Focus Intention <span>(optional — saved with your study log)</span>
              </label>
              <input
                value={timer.taskName}
                onChange={(e) => timer.setTaskName(e.target.value)}
                placeholder="e.g. MPPSC Polity PYQs 2018–2024 or Geography Monsoon notes…"
              />
            </div>

            <div className="focus-controls">
              <button className={`focus-primary-control ${timer.isRunning ? 'pause' : ''}`} onClick={timer.toggle}>
                {timer.isRunning ? 'Pause' : timer.elapsedSeconds > 0 ? 'Resume' : 'Start Focus'}
              </button>
              {timer.elapsedSeconds >= MIN_LOGGABLE_SECONDS && timer.phase === 'focus' && (
                <button className="btn ok" onClick={timer.completeEarly}>
                  ✓ Save & Plant Tree
                </button>
              )}
              {timer.phase === 'break' && (
                <button className="btn" onClick={timer.skipBreak}>
                  Skip Break
                </button>
              )}
              <button className="btn quiet" onClick={timer.reset}>
                Reset
              </button>
            </div>
          </div>

          <div className="focus-support-grid">
            <Card className="card-pad">
              <h3 style={{ marginBottom: 14 }}>Timer, Atmosphere & Soundscape</h3>
              <div className="focus-settings-groups">
                <div className="focus-settings-group">
                  <h3>Clock Face & Focus Duration</h3>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <Seg
                      options={[
                        { value: 'flip', label: 'Flip Clock' },
                        { value: 'circular', label: 'Progress Ring' },
                      ]}
                      value={timer.settings.timerDisplay}
                      onChange={(timerDisplay) => timer.updateTimerSettings({ timerDisplay })}
                    />
                    <div className="seg wrap-seg">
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
                  <div className="settings-inline">
                    <Field label="Focus (min)">
                      <input
                        type="number"
                        min={1}
                        max={180}
                        className="input input-sm"
                        value={timer.settings.focusMinutes}
                        onChange={(e) => timer.updateTimerSettings({ focusMinutes: Math.max(1, Math.min(180, Number(e.target.value) || 25)) })}
                      />
                    </Field>
                    <Field label="Break (min)">
                      <input
                        type="number"
                        min={1}
                        max={60}
                        className="input input-sm"
                        value={timer.settings.breakMinutes}
                        onChange={(e) => timer.updateTimerSettings({ breakMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 5)) })}
                      />
                    </Field>
                    <Field label="Long Break">
                      <input
                        type="number"
                        min={1}
                        max={60}
                        className="input input-sm"
                        value={timer.settings.longBreakMinutes}
                        onChange={(e) => timer.updateTimerSettings({ longBreakMinutes: Math.max(1, Math.min(60, Number(e.target.value) || 15)) })}
                      />
                    </Field>
                  </div>
                </div>

                <div className="focus-settings-group">
                  <h3>Visual Atmosphere</h3>
                  <div className="seg wrap-seg">
                    {([
                      { value: 'woodland', label: '🌲 Woodland' },
                      { value: 'rainfall', label: '🌧️ Rain' },
                      { value: 'night', label: '🌌 Night Sky' },
                      { value: 'fireside', label: '🔥 Fireside' },
                      { value: 'ocean', label: '🌊 Ocean' },
                      { value: 'lotr', label: '🧝 Shire' },
                    ] as Array<{ value: AtmosphereChoice; label: string }>).map((a) => (
                      <button key={a.value} className={timer.settings.atmosphere === a.value ? 'active' : ''} onClick={() => setAtmosphere(a.value)}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="focus-settings-group">
                  <h3>Web Audio Soundscape (Crossfade + Ambient SFX)</h3>
                  <label className="setting-switch">
                    <input
                      type="checkbox"
                      checked={timer.settings.soundEnabled}
                      onChange={(e) => timer.updateTimerSettings({ soundEnabled: e.target.checked })}
                    />
                    Enable ambient soundscape while focusing
                  </label>
                  <div className="seg wrap-seg">
                    {(Object.keys(SOUNDSCAPE_LABELS) as SoundscapeId[]).map((id) => (
                      <button
                        key={id}
                        className={timer.settings.soundscape === id ? 'active' : ''}
                        onClick={() => timer.updateTimerSettings({ soundscape: id })}
                      >
                        {SOUNDSCAPE_LABELS[id].icon} {SOUNDSCAPE_LABELS[id].label}
                      </button>
                    ))}
                  </div>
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
                </div>

                <div className="focus-settings-group">
                  <h3>Bells & Breaks</h3>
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
                      style={{ width: 92 }}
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
              </div>
            </Card>

            <Card>
              <CardHead title="Recent Focus Sessions" hint={`${db.focusSessions.length} total logged`} right={<button className="btn xs" onClick={() => navigate('/hours')}>All Hours</button>} />
              <div className="recent-session-list">
                {recent.length === 0 ? (
                  <div className="empty" style={{ padding: 24 }}>
                    <div className="small">No focus blocks logged yet today.</div>
                  </div>
                ) : (
                  recent.map((s) => (
                    <div key={s.id} className="recent-session-row">
                      <span className={`session-kind ${s.sessionType === 'break' ? 'break' : ''}`}>
                        {s.sessionType === 'break' ? '☕' : '⏱'}
                      </span>
                      <span>
                        <b>{s.taskName}</b>
                        <small>{new Date(s.startedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
                      </span>
                      <span className="mono small">{fmtDuration(s.durationMinutes)}</span>
                      <span className={`session-status ${s.completed ? 'complete' : ''}`}>{s.completed ? '✓' : 'Partial'}</span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </>
      )}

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
              <input type="number" min={1} max={1440} className="input" value={manualMins} onChange={(e) => setManualMins(e.target.value)} />
            </Field>
            <Field label="Task / Topic">
              <input className="input" value={manualTask} onChange={(e) => setManualTask(e.target.value)} placeholder="e.g. Geography Paper II" />
            </Field>
          </div>
          <div className="tiny muted">Preview timestamp: {new Date(composeManualStartedAt(manualDate, manualTime || null)).toLocaleString('en-IN')}</div>
        </form>
      </Modal>
    </div>
  );
}
