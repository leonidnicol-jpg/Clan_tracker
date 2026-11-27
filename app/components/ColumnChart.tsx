// Single-series column chart, server-rendered with plain HTML/CSS.
// Spec (dataviz skill): one hue, bars <= 24px with a 4px rounded data-end and a square
// baseline, hairline solid grid, selective direct labels (latest + highest), and a
// per-bar tooltip on hover AND keyboard focus. Every value is also in the page's table.

export interface ChartPoint {
  key: string;
  /** Category under the bar, e.g. a date. */
  label: string;
  value: number;
  /** Tooltip headline, e.g. "92.4% destruction". */
  detail: string;
  /** Tooltip second line, e.g. "vs Night Raiders · 12 Nov". */
  context?: string;
}

function niceStep(raw: number, integer: boolean) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  const step = n * p;
  return integer ? Math.max(1, Math.round(step)) : step;
}

function axis(maxValue: number, integer: boolean, fixedMax?: number) {
  if (fixedMax) {
    const step = fixedMax / 4;
    return { top: fixedMax, ticks: [0, step, step * 2, step * 3, fixedMax] };
  }
  const max = maxValue > 0 ? maxValue : 1;
  const step = niceStep(max / 4, integer);
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(v);
  return { top, ticks };
}

export function ColumnChart({
  title,
  subtitle,
  points,
  format,
  integer = false,
  fixedMax,
  tableNote = "Every value is listed in the table below.",
}: {
  title: string;
  subtitle?: string;
  points: ChartPoint[];
  format: (v: number) => string;
  integer?: boolean;
  fixedMax?: number;
  tableNote?: string;
}) {
  // A one-bar chart says less than a number; callers show a stat tile instead.
  if (points.length < 2) return null;

  const { top, ticks } = axis(Math.max(...points.map((p) => p.value)), integer, fixedMax);
  const n = points.length;
  const pct = (v: number) => (top > 0 ? (v / top) * 100 : 0);

  let maxIdx = 0;
  points.forEach((p, i) => {
    if (p.value >= points[maxIdx].value) maxIdx = i;
  });
  const labelEvery = Math.max(1, Math.ceil(n / 7));

  return (
    <figure className="chart">
      <figcaption className="chart-head">
        <span className="chart-title">{title}</span>
        {subtitle && <span className="chart-sub">{subtitle}</span>}
      </figcaption>
      <div className="chart-body">
        <div className="chart-y" aria-hidden>
          {ticks.map((t) => (
            <span key={t} style={{ bottom: `${pct(t)}%` }}>
              {format(t)}
            </span>
          ))}
        </div>
        <div className="chart-plot">
          {ticks.map((t) => (
            <span key={t} className={`chart-grid${t === 0 ? " chart-baseline" : ""}`} style={{ bottom: `${pct(t)}%` }} />
          ))}
          <ol className="chart-cols" aria-label={title}>
            {points.map((p, i) => {
              const h = pct(p.value);
              const edge = i < 2 ? " tip-start" : i > n - 3 ? " tip-end" : "";
              const showValue = i === n - 1 || i === maxIdx;
              const showLabel = i % labelEvery === 0 || i === n - 1;
              return (
                <li
                  key={p.key}
                  className={`chart-col${edge}`}
                  tabIndex={0}
                  aria-label={`${p.label}: ${p.detail}${p.context ? `, ${p.context}` : ""}`}
                >
                  <span className="chart-bar" style={{ height: `${h}%` }} />
                  {showValue && (
                    <span className="chart-value" style={{ bottom: `${h}%` }} aria-hidden>
                      {format(p.value)}
                    </span>
                  )}
                  {showLabel && (
                    <span className="chart-xlabel" aria-hidden>
                      {p.label}
                    </span>
                  )}
                  <span className="chart-tip" aria-hidden>
                    <strong>{p.detail}</strong>
                    {p.context && <span>{p.context}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      {tableNote && <p className="chart-note">{tableNote}</p>}
    </figure>
  );
}
