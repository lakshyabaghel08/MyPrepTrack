import React, { useEffect, useMemo, useState } from 'react';
import type { SoundscapeId } from './soundEngine';

export type FocusAtmosphereKind = SoundscapeId | 'night';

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

const LEAVES = Array.from({ length: 16 }, (_, i) => {
  const depth = i % 3;
  const scale = depth === 0 ? 0.72 : depth === 2 ? 1.15 : 1;
  return {
    id: i,
    depth,
    tone: i % 3,
    size: (6 + (i % 4) * 2) * scale,
    left: `${(i * 19 + 7) % 94}%`,
    drift: `${((i % 5) - 2) * 36}px`,
    sway: `${8 + (i % 4) * 4}px`,
    rot: `${(i % 2 ? 1 : -1) * (360 + (i % 4) * 90)}deg`,
    dur: `${22 + (i % 6) * 4}s`,
    delay: `-${(i * 2.1).toFixed(1)}s`,
    op: (0.24 + (i % 3) * 0.08) * (depth === 0 ? 0.65 : 1),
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
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  );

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
          {LEAVES.map((l) => (
            <div
              key={l.id}
              className={`particle-leaf depth-${l.depth} ${l.tone === 1 ? 'tone-b' : l.tone === 2 ? 'tone-c' : ''}`}
              style={
                {
                  width: l.size,
                  height: l.size,
                  '--left': l.left,
                  '--drift': l.drift,
                  '--sway': l.sway,
                  '--rot': l.rot,
                  '--dur': l.dur,
                  '--delay': l.delay,
                  '--op': l.op,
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
