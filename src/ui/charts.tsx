import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart as RechartsLineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { WEEKDAY_LABELS, dateFromKey, fmtDuration, todayKey } from '../lib/date';

const GRID = 'var(--chart-grid)';

const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--line-strong)',
  borderRadius: 'var(--radius-sm)',
  boxShadow: 'var(--shadow)',
  fontSize: 12.5,
  color: 'var(--text)',
  padding: '6px 10px',
} as const;

export function ColumnsChart({
  data,
  height = 180,
  unit = 'h',
  colors,
}: {
  data: { label: string; values: { name: string; value: number }[] }[];
  height?: number;
  unit?: string;
  colors?: string[];
}) {
  const palette = colors ?? ['var(--accent)', 'var(--geo)', 'var(--warn)'];
  const names = data[0]?.values.map((v) => v.name) ?? [];
  const rows = data.map((d) => {
    const row: Record<string, string | number> = { label: d.label };
    for (const v of d.values) row[v.name] = v.value;
    return row;
  });

  return (
    <div>
      {names.length > 0 && (
        <div style={{ display: 'flex', gap: 14, marginBottom: 8, flexWrap: 'wrap' }}>
          {names.map((n, i) => (
            <span key={n} className="tiny soft" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, background: palette[i % palette.length], display: 'inline-block' }} />
              {n}
            </span>
          ))}
        </div>
      )}
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 6, right: 6, left: -18, bottom: 0 }} barCategoryGap="24%">
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} width={38} />
            <Tooltip
              cursor={{ fill: 'var(--surface-2)', opacity: 0.6 }}
              contentStyle={TOOLTIP_STYLE}
              formatter={(value, name) => [`${value ?? 0}${unit}`, String(name ?? '')]}
            />
            {names.map((n, i) => (
              <Bar
                key={n}
                dataKey={n}
                fill={palette[i % palette.length]}
                radius={[5, 5, 0, 0]}
                maxBarSize={18}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function LineChart({
  series,
  height = 190,
  yMax,
  yMin = 0,
  suffix = '',
  xLabels,
}: {
  series: { name: string; color: string; points: number[] }[];
  height?: number;
  yMax?: number;
  yMin?: number;
  suffix?: string;
  xLabels?: string[];
}) {
  const n = Math.max(...series.map((s) => s.points.length), 1);
  const rows = Array.from({ length: n }, (_, i) => {
    const row: Record<string, string | number> = {
      label: xLabels?.[i] ?? `${i + 1}`,
    };
    for (const s of series) row[s.name] = s.points[i] ?? 0;
    return row;
  });

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <RechartsLineChart data={rows} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10.5, fill: 'var(--text-faint)' }}
            axisLine={false}
            tickLine={false}
            interval={n > 10 ? Math.max(0, Math.ceil(n / 7) - 1) : 0}
          />
          <YAxis
            domain={[yMin, yMax ?? 'auto']}
            tick={{ fontSize: 10.5, fill: 'var(--text-faint)' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => `${Math.round(v)}${suffix}`}
            width={42}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value, name) => [`${value ?? 0}${suffix}`, String(name ?? '')]}
          />
          {series.map((s) => (
            <Line
              key={s.name}
              type="monotone"
              dataKey={s.name}
              stroke={s.color}
              strokeWidth={2.2}
              dot={{ r: 2.6, fill: s.color, strokeWidth: 0 }}
              activeDot={{ r: 4.5, fill: s.color, stroke: 'var(--surface)', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </RechartsLineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HBars({ rows, tone }: { rows: { label: string; pct: number; hint?: string }[]; tone?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rows.map((r) => (
        <div key={r.label} className="row" style={{ gap: 12 }}>
          <span className="small soft" style={{ width: 170, flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.label}>
            {r.label}
          </span>
          <div className="grow">
            <div className="bar">
              <div style={{ width: `${r.pct}%`, background: tone ?? 'var(--accent-strong)' }} />
            </div>
          </div>
          <span className="tiny mono muted" style={{ width: 64, textAlign: 'right' }}>
            {r.pct}%{r.hint ? ` · ${r.hint}` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Donut({
  segments,
  size = 130,
  thickness = 14,
  centerLabel,
  centerSub,
}: {
  segments: { label: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerSub?: string;
}) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  const outerR = size / 2 - 2;
  const innerR = Math.max(8, outerR - thickness);
  const data = total > 0 ? segments.filter((s) => s.value > 0) : [{ label: 'Empty', value: 1, color: 'var(--surface-3)' }];

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <PieChart width={size} height={size}>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={innerR}
            outerRadius={outerR}
            startAngle={90}
            endAngle={-270}
            stroke="none"
            isAnimationActive={false}
          >
            {data.map((s) => (
              <Cell key={s.label} fill={s.color} />
            ))}
          </Pie>
        </PieChart>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', pointerEvents: 'none' }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18.5, fontVariantNumeric: 'tabular-nums' }}>{centerLabel}</div>
            {centerSub && <div className="tiny muted">{centerSub}</div>}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {segments.map((s) => (
          <span key={s.label} className="tiny soft" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: s.color, display: 'inline-block' }} />
            {s.label} · <b style={{ color: 'var(--text)' }}>{s.value}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Heatmap({ minutesByDay, weeks = 26 }: { minutesByDay: Map<string, number>; weeks?: number }) {
  const today = dateFromKey(todayKey());
  const end = new Date(today);
  end.setDate(end.getDate() + (6 - end.getDay()));
  const cells: { key: string; minutes: number }[] = [];
  const totalDays = weeks * 7;
  const start = new Date(end);
  start.setDate(start.getDate() - (totalDays - 1));
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ key, minutes: minutesByDay.get(key) ?? 0 });
  }
  const level = (m: number) => (m === 0 ? '' : m < 60 ? 'l1' : m < 150 ? 'l2' : m < 300 ? 'l3' : 'l4');
  return (
    <div>
      <div className="heatmap">
        {cells.map((c) => (
          <div key={c.key} className={`hm-cell ${level(c.minutes)}`} title={`${c.key}: ${fmtDuration(c.minutes)}`} />
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
        <span className="tiny muted">Last {weeks} weeks</span>
        <span className="row tiny muted" style={{ gap: 4 }}>
          Less
          <span className="hm-cell" />
          <span className="hm-cell l1" />
          <span className="hm-cell l2" />
          <span className="hm-cell l3" />
          <span className="hm-cell l4" />
          More
        </span>
      </div>
    </div>
  );
}

export function Sparkline({ points, color = 'var(--accent)', height = 46, fill = true }: { points: number[]; color?: string; height?: number; fill?: boolean }) {
  const n = Math.max(points.length, 1);
  const max = Math.max(1, ...points);
  const W = 120;
  const H = height;
  const x = (i: number) => (i / (n - 1 || 1)) * W;
  const y = (v: number) => H - 3 - (v / max) * (H - 8);
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} preserveAspectRatio="none">
      {fill && <path d={`${d} L ${W} ${H} L 0 ${H} Z`} fill={color} opacity="0.14" />}
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export { WEEKDAY_LABELS };
