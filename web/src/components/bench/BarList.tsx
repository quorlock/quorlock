"use client";
import { useState } from "react";

export type Bar = { label: string; value: number; display: string; note?: string };

/** Horizontal single-series bar chart (one hue), with hover/focus tooltip and a table view toggle. */
export function BarList({ title, unit, bars }: { title: string; unit: string; bars: Bar[] }) {
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...bars.map((b) => b.value), 1);
  return (
    <figure className="card p-6">
      <div className="flex items-start justify-between gap-4">
        <figcaption className="font-semibold">
          {title} <span className="text-sm font-normal text-muted">({unit})</span>
        </figcaption>
        <button type="button" onClick={() => setTable(!table)} className="rounded-md border border-line-strong px-2 py-1 font-mono text-[11px] text-muted hover:text-ink" aria-pressed={table}>
          {table ? "chart" : "table"}
        </button>
      </div>
      {table ? (
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Item</th><th className="py-2 text-right font-medium">{unit}</th></tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.label} className="border-t border-line">
                <td className="py-2">{b.label}{b.note && <span className="block text-xs text-muted">{b.note}</span>}</td>
                <td className="py-2 text-right font-mono">{b.value.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="mt-5 space-y-3">
          {bars.map((b, i) => (
            <li
              key={b.label}
              tabIndex={0}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className="relative grid grid-cols-[minmax(9rem,14rem)_1fr] items-center gap-4 rounded-md py-1 outline-offset-4"
              aria-label={`${b.label}: ${b.value.toLocaleString()} ${unit}`}
            >
              <span className="truncate text-sm text-ink/90">{b.label}</span>
              <span className="flex items-center gap-3">
                <span
                  className={`block h-3 rounded-r-[4px] bg-accent transition-opacity ${hover !== null && hover !== i ? "opacity-40" : ""}`}
                  style={{ width: `max(3px, ${(b.value / max) * 82}%)` }}
                />
                <span className="font-mono text-xs text-muted">{b.display}</span>
              </span>
              {hover === i && (
                <span role="tooltip" className="pointer-events-none absolute -top-9 left-40 z-10 whitespace-nowrap rounded-md border border-line-strong bg-surface-2 px-2.5 py-1.5 font-mono text-[11px] text-ink shadow-xl">
                  {b.value.toLocaleString()} {unit}{b.note ? ` · ${b.note}` : ""}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
