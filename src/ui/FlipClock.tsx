import { useEffect, useMemo, useRef, useState } from 'react';

export interface FlipClockParts {
  hours: string | null;
  minutes: string;
  seconds: string;
}

export function splitClockDigits(totalSeconds: number): FlipClockParts {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  return {
    hours: hours > 0 ? String(hours).padStart(2, '0') : null,
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
  };
}

function FlipDigit({ value }: { value: string }) {
  const [current, setCurrent] = useState(value);
  const [flip, setFlip] = useState<{ from: string; to: string; seq: number } | null>(null);
  const timerRef = useRef<number>();
  const seqRef = useRef(0);

  useEffect(() => {
    if (value === current) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    const from = current;
    setCurrent(value);
    setFlip({ from, to: value, seq: ++seqRef.current });
    timerRef.current = window.setTimeout(() => setFlip(null), 620);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [value, current]);

  const topStatic = current;
  const bottomStatic = flip ? flip.from : current;

  return (
    <div className="flip-digit" aria-hidden="true">
      <div className="flip-half top">
        <div className="val">{topStatic}</div>
      </div>
      <div className="flip-half bottom">
        <div className="val">{bottomStatic}</div>
      </div>
      {flip && (
        <React.Fragment key={flip.seq}>
          <div className="flip-half top flip-flap">
            <div className="val">{flip.from}</div>
          </div>
          <div className="flip-half bottom flip-flap">
            <div className="val">{flip.to}</div>
          </div>
        </React.Fragment>
      )}
    </div>
  );
}

import React from 'react';

export function FlipClock({ totalSeconds, label }: { totalSeconds: number; label: string }) {
  const parts = useMemo(() => splitClockDigits(totalSeconds), [totalSeconds]);

  return (
    <div className={`flip-clock ${parts.hours ? 'with-hours' : ''}`} role="timer" aria-live="off" aria-label={label}>
      {parts.hours && (
        <>
          <div className="flip-group">
            {parts.hours.split('').map((d, i) => (
              <FlipDigit key={`h${i}`} value={d} />
            ))}
          </div>
          <div className="flip-colon" aria-hidden="true">
            :
          </div>
        </>
      )}
      <div className="flip-group">
        {parts.minutes.split('').map((d, i) => (
          <FlipDigit key={`m${i}`} value={d} />
        ))}
      </div>
      <div className="flip-colon" aria-hidden="true">
        :
      </div>
      <div className="flip-group">
        {parts.seconds.split('').map((d, i) => (
          <FlipDigit key={`s${i}`} value={d} />
        ))}
      </div>
    </div>
  );
}

export function CircularClock({
  totalSeconds,
  maxSeconds,
  phase,
}: {
  totalSeconds: number;
  maxSeconds: number;
  phase: 'focus' | 'break';
}) {
  const parts = splitClockDigits(totalSeconds);
  const text = parts.hours ? `${parts.hours}:${parts.minutes}:${parts.seconds}` : `${parts.minutes}:${parts.seconds}`;
  const r = 84;
  const c = 2 * Math.PI * r;
  const ratio = maxSeconds > 0 ? Math.max(0, Math.min(1, totalSeconds / maxSeconds)) : 1;
  const offset = c * (1 - ratio);

  return (
    <div className="circular-clock" role="timer" aria-live="off">
      <svg width="210" height="210" viewBox="0 0 210 210">
        <circle cx="105" cy="105" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="10" />
        <circle
          cx="105"
          cy="105"
          r={r}
          fill="none"
          stroke={phase === 'break' ? 'var(--ok)' : 'var(--focus-accent, var(--accent))'}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform="rotate(-90 105 105)"
          style={{ transition: 'stroke-dashoffset 0.35s linear' }}
        />
      </svg>
      <div className="circular-clock-text mono">{text}</div>
    </div>
  );
}
