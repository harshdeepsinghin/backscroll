import { compact, shortMonth } from "../format.ts";

interface LineChartProps {
  values: number[];
  labels?: string[];
  height?: number;
  color?: "accent" | "teal";
  area?: boolean;
  format?: (value: number) => string;
}

export function LineChart({ values, labels, height = 170, color = "accent", area = true, format = compact }: LineChartProps) {
  if (values.length === 0) return <div className="empty">No series to plot.</div>;

  const width = 760;
  const pad = { left: 40, right: 10, top: 12, bottom: 22 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(...values, 1);
  const min = 0;
  const n = values.length;
  const x = (i: number) => pad.left + (n === 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const y = (v: number) => pad.top + innerH - ((v - min) / (max - min || 1)) * innerH;

  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const lineClass = color === "teal" ? "chart__line chart__line--teal" : "chart__line";

  const ticks = [0, 0.5, 1].map((f) => max * f);
  const labelIndexes = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];

  return (
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Time series">
      {ticks.map((tick) => (
        <g key={tick}>
          <line className="chart__grid" x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} />
          <text className="chart__axis" x={pad.left - 6} y={y(tick) + 3} textAnchor="end">
            {format(tick)}
          </text>
        </g>
      ))}
      {area && n > 1 ? (
        <polygon
          className="chart__area"
          points={`${pad.left},${pad.top + innerH} ${points} ${width - pad.right},${pad.top + innerH}`}
        />
      ) : null}
      <polyline className={lineClass} points={points} />
      {n <= 40
        ? values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={1.8} fill={color === "teal" ? "var(--teal)" : "var(--accent)"} />)
        : null}
      {labelIndexes.map((i) => (
        <text key={i} className="chart__axis" x={x(i)} y={height - 4} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
          {axisLabel(labels?.[i])}
        </text>
      ))}
    </svg>
  );
}

interface StackedBarChartProps {
  series: Array<{ label: string; values: number[] }>;
  labels: string[];
  height?: number;
  format?: (value: number) => string;
}

const SERIES_COLORS = ["var(--accent)", "var(--teal)", "var(--gold)", "#8d8270"];

export function StackedBarChart({ series, labels, height = 170, format = compact }: StackedBarChartProps) {
  if (labels.length === 0) return <div className="empty">No series to plot.</div>;
  const width = 760;
  const pad = { left: 40, right: 10, top: 12, bottom: 22 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const totals = labels.map((_, i) => series.reduce((n, s) => n + (s.values[i] ?? 0), 0));
  const max = Math.max(...totals, 1);
  const slot = innerW / labels.length;
  const barW = Math.max(2, slot * 0.62);

  const ticks = [0, 0.5, 1].map((f) => max * f);
  const labelEvery = Math.ceil(labels.length / 7);

  return (
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Stacked bars">
      {ticks.map((tick) => (
        <g key={tick}>
          <line className="chart__grid" x1={pad.left} x2={width - pad.right} y1={pad.top + innerH - (tick / max) * innerH} y2={pad.top + innerH - (tick / max) * innerH} />
          <text className="chart__axis" x={pad.left - 6} y={pad.top + innerH - (tick / max) * innerH + 3} textAnchor="end">
            {format(tick)}
          </text>
        </g>
      ))}
      {labels.map((label, i) => {
        let cursor = pad.top + innerH;
        return (
          <g key={label}>
            {series.map((s, si) => {
              const value = s.values[i] ?? 0;
              const h = (value / max) * innerH;
              cursor -= h;
              return h > 0 ? (
                <rect
                  key={s.label}
                  x={pad.left + i * slot + (slot - barW) / 2}
                  y={cursor}
                  width={barW}
                  height={Math.max(0.6, h)}
                  fill={SERIES_COLORS[si % SERIES_COLORS.length]}
                >
                  <title>{`${label} · ${s.label}: ${value}`}</title>
                </rect>
              ) : null;
            })}
            {i % labelEvery === 0 ? (
              <text className="chart__axis" x={pad.left + i * slot + slot / 2} y={height - 4} textAnchor="middle">
                {axisLabel(label)}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

interface BarsProps {
  rows: Array<{ label: string; value: number; note?: string }>;
  color?: "accent" | "teal" | "gold";
  format?: (value: number) => string;
  max?: number;
}

export function Bars({ rows, color = "accent", format = compact, max }: BarsProps) {
  if (rows.length === 0) return <div className="empty">Nothing recorded for this view.</div>;
  const peak = max ?? Math.max(...rows.map((r) => r.value), 1);
  const fillClass = color === "teal" ? "bar-row__fill bar-row__fill--teal" : color === "gold" ? "bar-row__fill bar-row__fill--gold" : "bar-row__fill";
  return (
    <div className="bars">
      {rows.map((row) => (
        <div className="bar-row" key={row.label}>
          <span className="bar-row__label" title={row.label}>
            {row.label}
          </span>
          <span className="bar-row__track">
            <span className={fillClass} style={{ width: `${Math.max(0, Math.min(100, (row.value / peak) * 100))}%` }} />
          </span>
          <span className="bar-row__value">{format(row.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function SplitBar({ parts }: { parts: Array<{ label: string; value: number; color: string }> }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <div>
      <div className="splitbar">
        {parts.map((part) => (
          <span
            key={part.label}
            className="splitbar__part"
            style={{ width: `${(part.value / total) * 100}%`, background: part.color }}
            title={`${part.label}: ${part.value}`}
          />
        ))}
      </div>
      <div className="legend">
        {parts.map((part) => (
          <span key={part.label}>
            <i style={{ background: part.color }} />
            {part.label} · {compact(part.value)}
          </span>
        ))}
      </div>
    </div>
  );
}

interface HeatmapProps {
  cells: Array<{ weekday: number; hour: number; count: number }>;
}

export function Heatmap({ cells }: HeatmapProps) {
  const max = Math.max(...cells.map((c) => c.count), 1);
  const lookup = new Map(cells.map((c) => [`${c.weekday}-${c.hour}`, c.count]));
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <div className="heatmap" role="img" aria-label="Activity by weekday and hour">
      <span />
      {Array.from({ length: 24 }, (_, h) => (
        <span className="heatmap__hour" key={`h${h}`}>
          {h % 6 === 0 ? h : ""}
        </span>
      ))}
      {days.map((day, d) => (
        <FragmentRow key={day} day={day} d={d} lookup={lookup} max={max} />
      ))}
    </div>
  );
}

function FragmentRow({
  day,
  d,
  lookup,
  max,
}: {
  day: string;
  d: number;
  lookup: Map<string, number>;
  max: number;
}) {
  return (
    <>
      <span className="heatmap__day">{day}</span>
      {Array.from({ length: 24 }, (_, h) => {
        const count = lookup.get(`${d}-${h}`) ?? 0;
        const level = count === 0 ? 0 : Math.min(5, 1 + Math.floor((count / max) * 4.999));
        return (
          <span
            className="heatmap__cell"
            data-level={level}
            key={`${d}-${h}`}
            title={`${day} ${String(h).padStart(2, "0")}:00 — ${count} recorded actions`}
          />
        );
      })}
    </>
  );
}

export function Gauge({ value, label }: { value: number | null; label: string }) {
  const percent = value === null ? 0 : Math.max(0, Math.min(1, value)) * 100;
  return (
    <div>
      <div className="bar-row" style={{ gridTemplateColumns: "1fr auto" }}>
        <span className="bar-row__track" style={{ height: 12 }}>
          <span className="bar-row__fill bar-row__fill--teal" style={{ width: `${percent}%` }} />
        </span>
        <span className="bar-row__value">{value === null ? "—" : `${percent.toFixed(0)}%`}</span>
      </div>
      <div className="card__note">{label}</div>
    </div>
  );
}


function axisLabel(label: string | undefined): string {
  if (!label) return "";
  if (/^\d{4}-\d{2}$/.test(label)) return `${shortMonth(label)} ${label.slice(2, 4)}`;
  return label;
}
