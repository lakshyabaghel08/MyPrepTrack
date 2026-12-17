import React, { useEffect, useState } from 'react';
import type { SoundscapeId } from './soundEngine';

export type FocusAtmosphereKind = SoundscapeId | 'night';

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

/** Deterministic PRNG so atmosphere particles render identically across re-renders without layout flash. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Exact Witherwood leaf parameters: 12 delicate 5px leaves, linear diagonal fall (20–45s), opacity 0.2–0.6. */
const WITHERWOOD_LEAVES = (() => {
  const rand = seeded(20261217);
  return Array.from({ length: 12 }, (_, i) => ({
    id: i,
    sx: `${(rand() * 100).toFixed(2)}%`,
    ex: `${((rand() - 0.5) * 60).toFixed(2)}%`,
    dur: `${(20 + rand() * 25).toFixed(2)}s`,
    op: Number((0.2 + rand() * 0.4).toFixed(3)),
    rot: `${Math.round(360 + rand() * 720)}deg`,
    delay: `${(rand() * -30).toFixed(2)}s`,
  }));
})();

const RAIN_DROPS = Array.from({ length: 84 }, (_, i) => {
  const far = i % 3 === 0;
  return {
    id: i,
    far,
    left: ((i * 29 + (i % 7) * 5) % 100) + '%',
    height: far ? 14 + (i % 4) * 3 : 18 + (i % 5) * 4,
    opacity: far ? 0.12 + (i % 4) * 0.03 : 0.2 + (i % 4) * 0.05,
    dur: (far ? 1.55 + (i % 5) * 0.18 : 0.95 + (i % 6) * 0.12) + 's',
    delay: -((i % 20) * 0.14) + 's',
  };
});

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
      {!reducedMotion && (kind === 'woodland' || kind === 'lotr') && (
        <div className="leaf-veil">
          {WITHERWOOD_LEAVES.map((l) => (
            <div
              key={l.id}
              className="particle-leaf"
              style={
                {
                  '--sx': l.sx,
                  '--ex': l.ex,
                  '--dur': l.dur,
                  '--op': l.op,
                  '--rot': l.rot,
                  animationDelay: l.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}
      {!reducedMotion && kind === 'rainfall' && (
        <div className="rain-veil">
          {RAIN_DROPS.map((d) => (
            <div
              key={d.id}
              className={`rain-drop ${d.far ? 'layer-far' : ''}`}
              style={{
                left: d.left,
                height: d.height,
                opacity: d.opacity,
                animationDuration: d.dur,
                animationDelay: d.delay,
              }}
            />
          ))}
        </div>
      )}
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
