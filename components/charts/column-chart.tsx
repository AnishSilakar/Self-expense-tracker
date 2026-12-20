"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatCompact, formatMoney } from "@/lib/format";

export type Series = { key: string; name: string; color: string };
export type Datum = { label: string; tooltipLabel?: string; values: Record<string, number> };

/**
 * Grouped column chart. Thin columns (≤ 24px) with 4px rounded data-ends, square
 * at the baseline, hairline grid, one axis. Each band is a hover/focus target that
 * shows every series' value, so values are reachable without aiming at a 2px mark.
 */
export function ColumnChart({ data, series, currency, height = 240, ariaLabel, labelEvery = 1 }: {
  data: Datum[];
  series: Series[];
  currency: string;
  height?: number;
  ariaLabel: string;
  /** show every Nth x-axis label (dense daily charts) */
  labelEvery?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  // Lay out at the real pixel width so text stays 11px on every screen size.
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const margin = { top: 12, right: 8, bottom: 26, left: 40 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const { ticks, max } = useMemo(() => {
    const peak = Math.max(0, ...data.flatMap((d) => series.map((s) => d.values[s.key] ?? 0)));
    return niceTicks(peak);
  }, [data, series]);

  const band = plotW / Math.max(data.length, 1);
  // Thin out x-axis labels so they never overlap (about 28px per label).
  const step = Math.max(labelEvery, Math.ceil(28 / band));
  const gap = 2;
  const groupPad = Math.max(band * 0.2, 2);
  const colW = Math.min(24, Math.max(2, (band - groupPad - gap * (series.length - 1)) / series.length));
  const groupW = colW * series.length + gap * (series.length - 1);
  const y = (v: number) => margin.top + plotH - (max > 0 ? (v / max) * plotH : 0);

  const activeDatum = active !== null ? data[active] : null;
  const tooltipLeft = active !== null ? ((margin.left + band * active + band / 2) / width) * 100 : 0;

  return (
    <div className="relative" ref={containerRef}>
      {series.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Legend">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} aria-hidden />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label={ariaLabel}
        onPointerLeave={() => setActive(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={margin.left} x2={width - margin.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--chart-axis)" : "var(--chart-grid)"} strokeWidth={1} />
            <text x={margin.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-ink-2)" className="tabular-nums">
              {formatCompact(t)}
            </text>
          </g>
        ))}

        {data.map((d, i) => {
          const x0 = margin.left + band * i + (band - groupW) / 2;
          const isActive = active === i;
          return (
            <g key={d.label + i}>
              {isActive && <rect x={margin.left + band * i} y={margin.top} width={band} height={plotH} fill="#0f172a" opacity={0.04} />}
              {series.map((s, si) => {
                const v = d.values[s.key] ?? 0;
                if (v <= 0) return null;
                const top = y(v);
                return (
                  <path
                    key={s.key}
                    d={columnPath(x0 + si * (colW + gap), top, colW, y(0) - top)}
                    fill={s.color}
                    opacity={active === null || isActive ? 1 : 0.55}
                  />
                );
              })}
              {i % step === 0 && (
                <text x={margin.left + band * i + band / 2} y={height - 8} textAnchor="middle" fontSize={11} fill="var(--chart-ink-2)">
                  {d.label}
                </text>
              )}
              {/* Hit target: the whole band, larger than the mark. */}
              <rect
                x={margin.left + band * i}
                y={margin.top}
                width={band}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${d.tooltipLabel ?? d.label}: ${series.map((s) => `${s.name} ${formatMoney(d.values[s.key] ?? 0, currency)}`).join(", ")}`}
                aria-describedby={isActive ? id : undefined}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className="outline-none focus-visible:stroke-emerald-600"
              />
            </g>
          );
        })}
      </svg>

      {activeDatum && (
        <div
          id={id}
          role="tooltip"
          className="pointer-events-none absolute top-6 z-10 min-w-36 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{ left: `clamp(80px, ${tooltipLeft}%, calc(100% - 80px))` }}
        >
          <p className="mb-1 text-slate-500">{activeDatum.tooltipLabel ?? activeDatum.label}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="h-0.5 w-3 rounded" style={{ backgroundColor: s.color }} aria-hidden />
                {s.name}
              </span>
              <span className="font-semibold tabular-nums text-slate-900">{formatMoney(activeDatum.values[s.key] ?? 0, currency)}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Column with 4px rounded top corners and a square base. */
function columnPath(x: number, top: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${top + h}Z`;
}

function niceTicks(peak: number) {
  if (peak <= 0) return { ticks: [0, 250, 500, 750, 1000], max: 1000 };
  const rough = peak / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const max = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= max + step / 2; t += step) ticks.push(t);
  return { ticks, max };
}
