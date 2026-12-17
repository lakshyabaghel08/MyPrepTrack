import { useEffect, useMemo, useState } from 'react';
import type { SoundscapeId } from './soundEngine';

export type FocusAtmosphereKind = SoundscapeId | 'night';

const RAIN_DROPS = Array.from({ length: 120 }, (_, i) => {
  const far = i % 3 === 0;
  return {
    id: i,
    far,
    left: ((i * 29 + (i % 7) * 5) % 100) + '%',
    height: far ? 16 + (i % 5) * 3 : 20 + (i % 5) * 5,
    opacity: far ? 0.14 + (i % 4) * 0.04 : 0.24 + (i % 4) * 0.07,
    dur: (far ? 1.5 + (i % 5) * 0.18 : 0.9 + (i % 6) * 0.12) + 's',
    delay: -((i % 20) * 0.14) + 's',
  };
});

const LEAVES = Array.from({ length: 14 }, (_, i) => ({
  id: i,
  depth: i % 3,
  tone: i % 3,
  size: 10 + (i % 4) * 2.5,
  sx: `${(i * 19 + 8) % 94}vw`,
  ex: `${((i % 5) - 2) * 8}vw`,
  sway: `${8 + (i % 4) * 4}px`,
  rot: `${(i % 2 ? 1 : -1) * (240 + (i % 4) * 60)}deg`,
  dur: `${22 + (i % 6) * 4}s`,
  delay: `-${i * 2.2}s`,
  op: 0.2 + (i % 3) * 0.09,
}));

const STARS = Array.from({ length: 44 }, (_, i) => ({
  id: i,
  left: `${(i * 23 + (i % 5) * 11) % 98}%`,
  top: `${(i * 17 + (i % 7) * 9) % 78}%`,
  size: i % 4 === 0 ? 2.5 : 1.5,
  dur: `${3 + (i % 4) * 1.1}s`,
  delay: `-${(i % 8) * 0.6}s`,
  op: 0.22 + (i % 5) * 0.11,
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
      setMeteors((m) => [...m.slice(-3), { id, left: `${10 + Math.random() * 65}%`, top: `${4 + Math.random() * 32}%`, width: 90 + Math.random() * 70 }]);
      window.setTimeout(() => setMeteors((m) => m.filter((x) => x.id !== id)), 1400);
    };
    const first = window.setTimeout(spawn, 2000);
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
                  '--sx': l.sx,
                  '--ex': l.ex,
                  '--sway': l.sway,
                  '--rot': l.rot,
                  '--dur': l.dur,
                  animationDelay: l.delay,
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
          <div className="rain-mist">
            <div className="mist-band" />
            <div className="mist-band b" />
          </div>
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
            <div key={m.id} className="shooting-star" style={{ left: m.left, top: m.top, '--star-width': `${m.width}px` } as React.CSSProperties} />
          ))}
        </div>
      )}
    </div>
  );
}
