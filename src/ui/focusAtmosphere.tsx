import React, { useEffect, useState } from 'react';

export type FocusAtmosphereKind = 'light' | 'night';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

const STARS = Array.from({ length: 42 }, (_, i) => ({
  id: i,
  left: `${(i * 23 + (i % 5) * 11) % 98}%`,
  top: `${(i * 17 + (i % 7) * 9) % 86}%`,
  size: i % 4 === 0 ? 2.2 : 1.4,
  dur: `${3.2 + (i % 4) * 1.1}s`,
  delay: `-${(i % 8) * 0.6}s`,
  op: 0.16 + (i % 5) * 0.09,
}));

export function FocusAtmosphere({ kind }: { kind: FocusAtmosphereKind }) {
  const [meteors, setMeteors] = useState<Array<{ id: number; left: string; top: string; width: number }>>([]);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if (kind !== 'night' || reducedMotion) {
      setMeteors([]);
      return;
    }
    let seq = 1;
    const spawn = () => {
      const id = seq++;
      setMeteors((m) => [
        ...m.slice(-2),
        { id, left: `${10 + Math.random() * 65}%`, top: `${4 + Math.random() * 32}%`, width: 90 + Math.random() * 65 },
      ]);
      window.setTimeout(() => setMeteors((m) => m.filter((x) => x.id !== id)), 1400);
    };
    const first = window.setTimeout(spawn, 2200);
    const interval = window.setInterval(spawn, 12000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [kind, reducedMotion]);

  return (
    <div className="focus-atmosphere-layer" aria-hidden="true">
      <div className="focus-glow">
        <div className="focus-glow-inner" />
      </div>
      {kind === 'night' && (
        <div className="night-sky">
          {STARS.map((s) => (
            <div
              key={s.id}
              className="star-dot"
              style={
                {
                  left: s.left,
                  top: s.top,
                  width: s.size,
                  height: s.size,
                  '--tw-dur': s.dur,
                  '--tw-delay': s.delay,
                  '--tw-op': s.op,
                } as React.CSSProperties
              }
            />
          ))}
          {meteors.map((m) => (
            <div
              key={m.id}
              className="shooting-star"
              style={{ left: m.left, top: m.top, '--star-width': `${m.width}px` } as React.CSSProperties}
            />
          ))}
        </div>
      )}
    </div>
  );
}
