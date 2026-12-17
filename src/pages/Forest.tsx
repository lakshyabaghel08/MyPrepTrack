import { useMemo } from 'react';
import { fmtDuration, todayKey } from '../lib/date';
import { FOREST_TIERS, focusMinutesByApplicationDay, forestLevelForMinutes } from '../store/selectors';
import { useStore } from '../store/store';
import { Card, CardHead } from '../ui/components';
import { navigate } from '../ui/router';
import { triggerHaptic } from '../ui/soundEngine';

export function Forest() {
  const { db } = useStore();
  const f = db.forest;
  const today = todayKey();
  const todaySessionMinutes = useMemo(() => focusMinutesByApplicationDay(db).get(today) ?? 0, [db, today]);
  const effectiveToday = Math.max(todaySessionMinutes, f.lastFocusDate === today ? f.todayFocusMinutes : 0);
  const currentTier = forestLevelForMinutes(effectiveToday);

  const living = f.livingTrees;
  const celestial = Math.floor(living / 1000);
  const elder = Math.floor((living % 1000) / 100);
  const mature = Math.floor((living % 100) / 10);
  const young = living % 10;

  const layers = [
    { label: 'Celestial Spire (1,000s)', icon: '🏛️', count: celestial, desc: `${celestial} × 1,000 trees` },
    { label: 'Elder Canopy (100s)', icon: '🌳', count: elder, desc: `${elder} × 100 trees` },
    { label: 'Mature Grove (10s)', icon: '🌲', count: mature, desc: `${mature} × 10 trees` },
    { label: 'Young Flora (1s)', icon: '🌱', count: young, desc: `${young} sapling${young === 1 ? '' : 's'}` },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Forest Canopy</h1>
          <div className="sub">Every completed focus block plants living trees — peaceful growth with zero penalty</div>
        </div>
        <button className="btn primary" onClick={() => navigate('/timer')}>⏱ Plant a Tree</button>
      </div>

      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        <Card className="stat-card">
          <div className="stat-label">Today's Level</div>
          <div className="stat-value" style={{ fontSize: 21 }}>{currentTier.icon} {currentTier.name}</div>
          <div className="stat-extra">{currentTier.title}</div>
        </Card>
        <Card className="stat-card">
          <div className="stat-label">Living Trees</div>
          <div className="stat-value" style={{ color: 'var(--ok)' }}>{living.toLocaleString('en-IN')}</div>
          <div className="stat-extra">compressed across 4 canopy tiers</div>
        </Card>
        <Card className="stat-card">
          <div className="stat-label">Total Sanctuary Time</div>
          <div className="stat-value">{fmtDuration(f.totalFocusMinutes)}</div>
          <div className="stat-extra">Best day: {fmtDuration(f.bestDayMinutes)}</div>
        </Card>
        <Card className="stat-card">
          <div className="stat-label">Forest Streak</div>
          <div className="stat-value">🔥 {f.streakDays}d</div>
          <div className="stat-extra">{fmtDuration(effectiveToday)} today</div>
        </Card>
      </div>

      <Card className="card-pad forest-canopy-card" style={{ marginBottom: 18 }}>
        <CardHead title="Your Living Canopy" hint={living === 0 ? 'Complete a focus block to plant your first sapling' : `${living} trees thriving`} />
        <div className="forest-canopy-grid" style={{ marginTop: 14 }}>
          {living === 0 ? (
            <div className="empty" style={{ padding: 28 }}>
              <div className="big">🌱</div>
              <div className="title">Your clearing awaits</div>
              <div className="small muted">Start a Pomodoro or Stopwatch block in Focus Sanctuary to plant trees here.</div>
            </div>
          ) : (
            layers.map(
              (layer) =>
                layer.count > 0 && (
                  <div key={layer.label} className="forest-layer">
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                      <span className="small" style={{ fontWeight: 700 }}>{layer.label}</span>
                      <span className="tiny muted">{layer.desc}</span>
                    </div>
                    <div className="forest-icons">
                      {Array.from({ length: layer.count }, (_, i) => (
                        <span
                          key={i}
                          className="forest-tree-icon"
                          onMouseEnter={() => triggerHaptic('light')}
                          title={layer.label}
                        >
                          {layer.icon}
                        </span>
                      ))}
                    </div>
                  </div>
                ),
            )
          )}
        </div>
      </Card>

      <Card className="card-pad">
        <CardHead title="Daily Forest Ascension Tiers" hint="Resets at 4:00 AM study day boundary" />
        <div className="grid cols-4" style={{ marginTop: 14 }}>
          {FOREST_TIERS.map((tier, i) => {
            const prevMax = i === 0 ? 0 : FOREST_TIERS[i - 1].maxHours;
            const unlocked = effectiveToday / 60 >= prevMax;
            const active = tier.name === currentTier.name;
            return (
              <div
                key={tier.name}
                className="card card-pad"
                style={{
                  borderColor: active ? 'var(--ok)' : undefined,
                  background: active ? 'var(--ok-soft)' : undefined,
                  opacity: unlocked ? 1 : 0.55,
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 22 }}>{tier.icon}</span>
                  <span className="tiny mono muted">
                    {Number.isFinite(tier.maxHours) ? `${prevMax}–${tier.maxHours}h` : `${prevMax}h+`}
                  </span>
                </div>
                <div style={{ fontWeight: 700, marginTop: 6 }}>{tier.name}</div>
                <div className="tiny muted">{tier.title}</div>
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}
