"use client";

import { useState } from "react";

export interface Column {
  key: string;
  label: string;
  title?: string;
  format?: "int" | "dec1" | "dec2" | "pct";
}

type Row = Record<string, string | number | null> & { player_tag: string; name: string; in_clan: number };

const fmt = (v: unknown, f: Column["format"]): string => {
  if (typeof v !== "number") return v == null ? "–" : String(v);
  switch (f) {
    case "dec1":
      return v.toFixed(1);
    case "dec2":
      return v.toFixed(2);
    case "pct":
      return `${v.toFixed(1)}%`;
    default:
      return Math.round(v).toLocaleString("en-US");
  }
};

export function StatsTable({
  rows,
  columns,
  defaultSort,
  showTh,
}: {
  rows: Row[];
  columns: Column[];
  defaultSort: string;
  showTh?: boolean;
}) {
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: defaultSort, desc: true });
  const [hideFormer, setHideFormer] = useState(false);

  const visible = rows
    .filter((r) => !hideFormer || r.in_clan)
    .sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av ?? "").localeCompare(String(bv ?? ""), undefined, { sensitivity: "base" });
      return sort.desc ? -cmp : cmp;
    });

  const header = (key: string, label: string, title?: string, alignLeft = false) => (
    <th
      key={key}
      title={title}
      className={alignLeft ? "left" : undefined}
      aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
      >
        {label}
        <span className="arrow">{sort.key === key ? (sort.desc ? "▼" : "▲") : ""}</span>
      </button>
    </th>
  );

  const formerCount = rows.filter((r) => !r.in_clan).length;

  return (
    <>
      {formerCount > 0 && (
        <label className="toggle">
          <input type="checkbox" checked={hideFormer} onChange={(e) => setHideFormer(e.target.checked)} />
          Hide {formerCount} former member{formerCount === 1 ? "" : "s"}
        </label>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="rank">#</th>
              {header("name", "Player", undefined, true)}
              {columns.map((c) => header(c.key, c.label, c.title))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => (
              <tr key={r.player_tag} className={r.in_clan ? undefined : "former"}>
                <td className="rank">{i + 1}</td>
                <td className="left">
                  <div className="player">
                    <span className="pname">{r.name}</span>
                    {showTh && r.th ? <span className="th">TH{r.th}</span> : null}
                    {!r.in_clan && <span className="badge">left clan</span>}
                    <span className="ptag">{r.player_tag}</span>
                  </div>
                </td>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={
                      c.key === "missed" && Number(r.missed) > 0
                        ? "warn"
                        : c.key === "stars"
                          ? "star"
                          : c.key === "loot"
                            ? "gold-amount"
                            : undefined
                    }
                  >
                    {fmt(r[c.key], c.format)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
