import { compact, month, shortMonth } from "../format.ts";

interface LineChartProps {
  values: number[];
  labels?: string[];
  height?: number;
  color?: "accent" | "teal";
  area?: boolean;
  format?: (value: number) => string;
  annotations?: Array<{ index: number; label: string }>;
}

export function LineChart({
  values,
  labels,
  height = 170,
  color = "accent",
  area = true,
  format = compact,
  annotations = [],
}: LineChartProps) {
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
        ? values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={1.8} fill="var(--accent)" />)
        : null}
      {annotations.map((annotation) => (
        <g key={`${annotation.index}-${annotation.label}`}>
          <line
            x1={x(annotation.index)}
            x2={x(annotation.index)}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke="var(--border-strong)"
            strokeDasharray="3 3"
          />
          <text
            className="chart__axis"
            x={x(annotation.index) + 4}
            y={pad.top + 8}
            style={{ fontSize: 9, fill: "var(--accent)" }}
          >
            {annotation.label}
          </text>
        </g>
      ))}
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

const SERIES_COLORS = ["var(--accent)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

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

/** A 24-hour radial clock: one bar per hour, the peak called out in the middle. */
export function DayClock({ hours, size = 250 }: { hours: number[]; size?: number }) {
  const values = hours.length === 24 ? hours : [...hours, ...new Array(24).fill(0)].slice(0, 24);
  const max = Math.max(...values, 1);
  const peak = values.indexOf(max);
  const cx = size / 2;
  const cy = size / 2;
  const inner = size * 0.235;
  const outer = size * 0.415;
  const total = values.reduce((a, b) => a + b, 0);
  const labels = [0, 6, 12, 18];

  const point = (radius: number, angle: number) => [
    cx + radius * Math.cos(angle),
    cy + radius * Math.sin(angle),
  ] as const;

  return (
    <svg
      className="chart"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`Activity by hour, peak at ${peak}:00`}
    >
      <circle cx={cx} cy={cy} r={outer + 7} fill="none" stroke="var(--border)" />
      <circle cx={cx} cy={cy} r={inner - 5} fill="none" stroke="var(--border)" strokeDasharray="2 4" />
      {values.map((count, hour) => {
        const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
        const next = ((hour + 0.78) / 24) * Math.PI * 2 - Math.PI / 2;
        const radius = inner + (count / max) * (outer - inner);
        const [x0, y0] = point(inner, angle);
        const [x1, y1] = point(radius, angle);
        const [x2, y2] = point(radius, next);
        const [x3, y3] = point(inner, next);
        const path = [
          `M ${x0} ${y0}`,
          `L ${x1} ${y1}`,
          `A ${radius} ${radius} 0 0 1 ${x2} ${y2}`,
          `L ${x3} ${y3}`,
          `A ${inner} ${inner} 0 0 0 ${x0} ${y0}`,
          "Z",
        ].join(" ");
        return (
          <path
            key={hour}
            d={path}
            fill={count === max ? "var(--accent)" : "var(--accent)"}
            opacity={count === 0 ? 0.12 : 0.28 + 0.62 * (count / max)}
          >
            <title>{`${String(hour).padStart(2, "0")}:00 — ${count} actions`}</title>
          </path>
        );
      })}
      {labels.map((hour) => {
        const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2;
        const [x, y] = point(outer + 18, angle);
        return (
          <text
            key={hour}
            x={x}
            y={y + 3}
            textAnchor="middle"
            className="chart__axis"
            style={{ fontSize: 9 }}
          >
            {String(hour).padStart(2, "0")}
          </text>
        );
      })}
      <text x={cx} y={cy - 2} textAnchor="middle" style={{ fontFamily: "var(--display)", fontSize: 24, fill: "var(--ink)" }}>
        {String(peak).padStart(2, "0")}:00
      </text>
      <text x={cx} y={cy + 16} textAnchor="middle" style={{ fontSize: 10, fill: "var(--muted)" }}>
        peak hour
      </text>
      <text x={cx} y={cy + 34} textAnchor="middle" style={{ fontSize: 9, fill: "var(--faint)" }}>
        {total.toLocaleString()} actions
      </text>
    </svg>
  );
}

interface TreemapRow {
  label: string;
  value: number;
}

interface Rect {
  item: TreemapRow;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A mosaic of creators: area is weighted attention. */
export function Treemap({ rows, height = 280 }: { rows: TreemapRow[]; height?: number }) {
  const items = rows.filter((row) => row.value > 0).slice(0, 10);
  if (items.length === 0) return <div className="empty">No attention signals.</div>;
  const width = 620;
  const rects = mosaic(items, 0, 0, width, height);
  const max = Math.max(...items.map((item) => item.value), 1);
  return (
    <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Attention by creator">
      {rects.map((rect) => {
        const opacity = 0.18 + 0.72 * (rect.item.value / max);
        const large = rect.w > 74 && rect.h > 34;
        return (
          <g key={rect.item.label}>
            <rect
              x={rect.x + 1}
              y={rect.y + 1}
              width={Math.max(0, rect.w - 2)}
              height={Math.max(0, rect.h - 2)}
              rx={3}
              fill="var(--accent)"
              opacity={opacity}
            >
              <title>{`${rect.item.label} — ${rect.item.value}`}</title>
            </rect>
            {large ? (
              <>
                <text x={rect.x + 9} y={rect.y + 21} style={{ fontSize: 13, fill: opacity > 0.55 ? "#f7fbf9" : "var(--ink)" }}>
                  {rect.item.label.length > 22 ? `${rect.item.label.slice(0, 21)}…` : rect.item.label}
                </text>
                <text
                  x={rect.x + 9}
                  y={rect.y + 36}
                  style={{ fontFamily: "var(--mono)", fontSize: 10.5, fill: opacity > 0.55 ? "#dfeeea" : "var(--muted)" }}
                >
                  {rect.item.value.toFixed(0)}
                </text>
              </>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function mosaic(items: TreemapRow[], x: number, y: number, w: number, h: number, vertical = true): Rect[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [{ item: items[0] as TreemapRow, x, y, w, h }];
  const total = items.reduce((n, item) => n + item.value, 0);
  if (total <= 0) return [];
  let acc = 0;
  let cutoff = 0;
  while (cutoff < items.length - 1 && acc < total / 2) {
    acc += items[cutoff]?.value ?? 0;
    cutoff += 1;
  }
  cutoff = Math.max(1, Math.min(items.length - 1, cutoff));
  const first = items.slice(0, cutoff);
  const second = items.slice(cutoff);
  const firstTotal = first.reduce((n, item) => n + item.value, 0);
  const ratio = Math.min(0.92, Math.max(0.08, firstTotal / total));
  if (vertical) {
    return [
      ...mosaic(first, x, y, w * ratio, h, false),
      ...mosaic(second, x + w * ratio, y, w * (1 - ratio), h, false),
    ];
  }
  return [
    ...mosaic(first, x, y, w, h * ratio, true),
    ...mosaic(second, x, y + h * ratio, w, h * (1 - ratio), true),
  ];
}

/** Stacked monthly areas for a handful of categories. */
export function StackedArea({
  series,
  labels,
  height = 210,
}: {
  series: Array<{ label: string; values: number[] }>;
  labels: string[];
  height?: number;
}) {
  if (labels.length === 0) return <div className="empty">No monthly categories.</div>;
  const width = 760;
  const pad = { left: 38, right: 10, top: 10, bottom: 22 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const totals = labels.map((_, i) => series.reduce((n, s) => n + (s.values[i] ?? 0), 0));
  const max = Math.max(...totals, 1);
  const x = (i: number) => pad.left + (i * innerW) / Math.max(1, labels.length - 1);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const colors = ["var(--accent)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "#9fb3ae"];
  const cumulative = labels.map(() => 0);
  const paths = series.map((s) => {
    const top: string[] = [];
    const bottom: string[] = [];
    labels.forEach((_, i) => {
      const base = cumulative[i] ?? 0;
      const next = base + (s.values[i] ?? 0);
      top.push(`${x(i).toFixed(1)},${y(next).toFixed(1)}`);
      bottom.unshift(`${x(i).toFixed(1)},${y(base).toFixed(1)}`);
      cumulative[i] = next;
    });
    return `M ${top.join(" L ")} L ${bottom.join(" L ")} Z`;
  });
  const labelEvery = Math.ceil(labels.length / 6);
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly category mix">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="chart__grid" x1={pad.left} x2={width - pad.right} y1={y(max * f)} y2={y(max * f)} />
            <text className="chart__axis" x={pad.left - 6} y={y(max * f) + 3} textAnchor="end">
              {Math.round(max * f)}
            </text>
          </g>
        ))}
        {paths.map((path, index) => (
          <path key={series[index]?.label ?? index} d={path} fill={colors[index % colors.length]} opacity={0.88} />
        ))}
        {labels.map((label, i) =>
          i % labelEvery === 0 ? (
            <text key={label} className="chart__axis" x={x(i)} y={height - 4} textAnchor="middle">
              {axisLabel(label)}
            </text>
          ) : null,
        )}
      </svg>
      <div className="legend">
        {series.map((s, index) => (
          <span key={s.label}>
            <i style={{ background: colors[index % colors.length] }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Conversation balance: you on the left, them on the right, from a centre axis. */
export function DivergingBars({
  rows,
}: {
  rows: Array<{ label: string; left: number; right: number }>;
}) {
  if (rows.length === 0) return <div className="empty">No conversation data.</div>;
  const max = Math.max(...rows.flatMap((row) => [row.left, row.right]), 1);
  return (
    <div>
      <div className="diverge">
        {rows.map((row) => (
          <div className="diverge__row" key={row.label}>
            <span className="diverge__side diverge__side--left">
              <span className="diverge__value">{row.left}</span>
              <span className="diverge__bar diverge__bar--you" style={{ width: `${(row.left / max) * 100}%` }} />
            </span>
            <span className="diverge__label" title={row.label}>
              {row.label}
            </span>
            <span className="diverge__side diverge__side--right">
              <span className="diverge__bar diverge__bar--them" style={{ width: `${(row.right / max) * 100}%` }} />
              <span className="diverge__value">{row.right}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="legend">
        <span><i style={{ background: "var(--accent)" }} /> Sent by you</span>
        <span><i style={{ background: "var(--gold)" }} /> Received</span>
      </div>
    </div>
  );
}


/** A compact monthly pulse: one bar per month, the peak month marked. */
export function MonthStrip({ rows }: { rows: Array<{ month: string; count: number }> }) {
  if (rows.length === 0) return <div className="empty">No dated activity.</div>;
  const max = Math.max(...rows.map((row) => row.count), 1);
  return (
    <div className="monthstrip" role="img" aria-label="Recorded activity by month">
      {rows.map((row) => {
        const peak = row.count === max;
        return (
          <span
            key={row.month}
            className={`monthstrip__bar${peak ? " is-peak" : ""}`}
            style={{
              height: row.count === 0 ? "1px" : `${Math.max(3, (row.count / max) * 100)}%`,
              opacity: peak ? 1 : row.count === 0 ? 0.16 : 0.28 + 0.55 * (row.count / max),
            }}
            title={`${month(row.month)} — ${row.count} recorded actions${peak ? " (peak)" : ""}`}
          />
        );
      })}
    </div>
  );
}
