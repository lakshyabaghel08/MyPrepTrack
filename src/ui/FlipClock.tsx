import React, { useEffect, useMemo, useRef, useState } from 'react';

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

/** Total split-flap duration: 300ms falling top flap + 300ms rising bottom flap. */
const FLAP_MS = 600;

function FlipDigit({ value, animate }: { value: string; animate: boolean }) {
  const [current, setCurrent] = useState(value);
  const [flip, setFlip] = useState<{ from: string; to: string; seq: number } | null>(null);
  const timerRef = useRef<number>();
  const seqRef = useRef(0);

  useEffect(() => {
    if (value === current) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);

    if (!animate) {
      setCurrent(value);
      setFlip(null);
      return;
    }

    const from = current;
    setCurrent(value);
    setFlip({ from, to: value, seq: ++seqRef.current });
    timerRef.current = window.setTimeout(() => setFlip(null), FLAP_MS + 20);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [value, current, animate]);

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

export function FlipClock({
  totalSeconds,
  label,
  animate = true,
}: {
  totalSeconds: number;
  label: string;
  animate?: boolean;
}) {
  const parts = useMemo(() => splitClockDigits(totalSeconds), [totalSeconds]);
  const prevHasHoursRef = useRef(Boolean(parts.hours));
  const structuralChange = prevHasHoursRef.current !== Boolean(parts.hours);

  useEffect(() => {
    prevHasHoursRef.current = Boolean(parts.hours);
  }, [parts.hours]);

  const allowAnimate = animate && !structuralChange;

  return (
    <div
      className={`flip-clock ${parts.hours ? 'with-hours' : ''} ${animate ? 'is-running' : ''}`}
      role="timer"
      aria-live="off"
      aria-label={label}
    >
      {parts.hours && (
        <>
          <div className="flip-group">
            {parts.hours.split('').map((d, i) => (
              <FlipDigit key={`h${i}`} value={d} animate={allowAnimate} />
            ))}
          </div>
          <div className="flip-colon" aria-hidden="true">
            :
          </div>
        </>
      )}
      <div className="flip-group">
        {parts.minutes.split('').map((d, i) => (
          <FlipDigit key={`m${i}`} value={d} animate={allowAnimate} />
        ))}
      </div>
      <div className="flip-colon" aria-hidden="true">
        :
      </div>
      <div className="flip-group">
        {parts.seconds.split('').map((d, i) => (
          <FlipDigit key={`s${i}`} value={d} animate={allowAnimate} />
        ))}
      </div>
    </div>
  );
}
