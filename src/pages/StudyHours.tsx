import { useMemo } from 'react';
import { addDays, computeStreak, dateFromKey, fmtDuration, startOfWeek, todayKey, WEEKDAY_LABELS } from '../lib/date';
import { focusMinutesByApplicationDay } from '../store/selectors';
import { useStore } from '../store/store';
import { ColumnsChart, Heatmap, Sparkline } from '../ui/charts';
import { Card, CardHead, Empty } from '../ui/components';
import { Icon } from '../ui/icons';
import { navigate } from '../ui/router';

export function StudyHours() {
  const { db } = useStore();
  const today = todayKey();
  const minutesByDay = useMemo(() => focusMinutesByApplicationDay(db), [db]);

  const days30 = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => {
        const key = addDays(today, -(29 - i));
        return { key, minutes: minutesByDay.get(key) ?? 0 };
      }),
    [minutesByDay, today],
  );

  const activeDays = useMemo(() => {
    const s = new Set<string>();
    for (const [k, mins] of minutesByDay.entries()) if (mins > 0) s.add(k);
    for (const t of db.tasks) if (t.completedAt) s.add(todayKey(new Date(t.completedAt)));
    return s;
  }, [minutesByDay, db.tasks]);

  const streak = computeStreak(activeDays, today);
  const bestStreak = useMemo(() => {
    const sorted = [...activeDays].sort();
    let best = 0;
    let cur = 0;
    let prev = '';
    for (const d of sorted) {
      if (prev && addDays(prev, 1) === d) cur++;
      else cur = 1;
      best = Math.max(best, cur);
      prev = d;
    }
    return best;
  }, [activeDays]);

  const weekStart = startOfWeek(today);
  const thisWeekMin = days30.filter((d) => d.key >= weekStart).reduce((a, d) => a + d.minutes, 0);
  const lastWeekMin = Array.from({ length: 7 }, (_, i) => minutesByDay.get(addDays(weekStart, -(7 - i))) ?? 0).reduce((a, b) => a + b, 0);
  const activeLast30 = days30.filter((d) => d.minutes > 0).length;
  const avgPerActiveDay = activeLast30 ? Math.round(days30.reduce((a, d) => a + d.minutes, 0) / activeLast30) : 0;
  const targetHit30 = days30.filter((d) => d.minutes >= db.settings.dailyTargetMinutes).length;

  const weekBars = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const key = addDays(weekStart, i);
        const d = dateFromKey(key);
        return {
          label: WEEKDAY_LABELS[d.getDay()],
          values: [{ name: 'hrs', value: Math.round(((minutesByDay.get(key) ?? 0) / 60) * 10) / 10 }],
        };
      }),
    [minutesByDay, weekStart],
  );

  const last7 = days30.slice(-7).map((d) => d.minutes);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Study Hours & Consistency</h1>
          <div className="sub">Focus blocks &amp; manual study logs · 4:00 AM study-day boundary</div>
        </div>
        <button className="btn primary" onClick={() => navigate('/timer')}>
          <Icon name="timer" size={15} /> Open Focus
        </button>
      </div>

      <div className="grid cols-5" style={{ marginBottom: 14 }}>
        <Card className="stat-card"><div className="stat-value" style={{ color: 'var(--bad)' }}>{streak}d</div><div className="stat-label">Current streak</div><div className="stat-extra">best {bestStreak}d</div></Card>
        <Card className="stat-card"><div className="stat-value">{fmtDuration(thisWeekMin)}</div><div className="stat-label">This week</div><div className="stat-extra">{lastWeekMin ? `${thisWeekMin >= lastWeekMin ? '+' : ''}${Math.round(((thisWeekMin - lastWeekMin) / lastWeekMin) * 100)}% vs last` : 'fresh week'}</div></Card>
        <Card className="stat-card"><div className="stat-value">{fmtDuration(avgPerActiveDay)}</div><div className="stat-label">Avg / active day</div><div className="stat-extra">last 30 days</div></Card>
        <Card className="stat-card"><div className="stat-value">{activeLast30}/30</div><div className="stat-label">Active days</div></Card>
        <Card className="stat-card"><div className="stat-value">{targetHit30}</div><div className="stat-label">Target hit</div><div className="stat-extra">≥ {fmtDuration(db.settings.dailyTargetMinutes)}</div></Card>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr', marginBottom: 14 }}>
        <Card>
          <CardHead title="Consistency heatmap" hint="focus minutes per day" />
          <div className="card-pad" style={{ paddingTop: 14 }}>
            {minutesByDay.size === 0 ? <Empty icon="▥" title="No focus data yet" /> : <Heatmap minutesByDay={minutesByDay} />}
          </div>
        </Card>
        <Card>
          <CardHead title="Last 7 days trend" />
          <div className="card-pad" style={{ paddingTop: 14 }}>
            <Sparkline points={last7} color="var(--geo)" height={60} />
            <hr className="divider" />
            <ColumnsChart data={weekBars} height={110} />
          </div>
        </Card>
      </div>
    </>
  );
}
