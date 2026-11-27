"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DownloadIcon, SearchIcon } from "@/app/components/icons";
import { fmtDate, roleLabel } from "@/lib/format";

export interface Column {
  key: string;
  label: string;
  title?: string;
  format?: "int" | "dec1" | "dec2" | "pct" | "pct0" | "date" | "text" | "trophies";
  /** Sort by a different (numeric) field, e.g. role -> role_rank. */
  sortKey?: string;
  /** Draw a small bar behind the value, relative to the column's largest value. */
  bar?: boolean;
  tone?: "warn" | "gold" | "star";
  /** Lower is better (sorts ascending first), e.g. stars conceded on defense. */
  lowFirst?: boolean;
}

type Cell = string | number | null;
export type Row = Record<string, Cell> & { player_tag: string; name: string; in_clan: number };

const TH_TIERS = (th: number) =>
  th >= 17 ? "t17" : th >= 15 ? "t15" : th >= 13 ? "t13" : th >= 11 ? "t11" : th >= 9 ? "t9" : "t1";

function fmt(v: Cell, f: Column["format"]): string {
  if (v == null || v === "") return f === "date" ? "Before tracking" : "–";
  if (f === "date") return fmtDate(String(v));
  if (f === "text") return f === "text" && typeof v === "string" ? (roleLabel(v) ?? v) : String(v);
  if (typeof v !== "number") return String(v);
  switch (f) {
    case "dec1":
      return v.toFixed(1);
    case "dec2":
      return v.toFixed(2);
    case "pct":
      return `${v.toFixed(1)}%`;
    case "pct0":
      return `${Math.round(v)}%`;
    default:
      return Math.round(v).toLocaleString("en-US");
  }
}

/** Quote a CSV field, and stop spreadsheet apps from running names like "=HYPERLINK(...)". */
function csvField(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function StatsTable({
  rows,
  columns,
  defaultSort,
  clanSlug,
  csvName,
  showTh = true,
  showRole = true,
}: {
  rows: Row[];
  columns: Column[];
  defaultSort: string;
  clanSlug: string;
  csvName: string;
  showTh?: boolean;
  showRole?: boolean;
}) {
  const initialLowFirst = columns.find((c) => c.key === defaultSort)?.lowFirst ?? false;
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: defaultSort, desc: !initialLowFirst });
  const [hideFormer, setHideFormer] = useState(false);
  const [query, setQuery] = useState("");

  const maxima = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of columns) {
      if (!c.bar) continue;
      m[c.key] = Math.max(0, ...rows.map((r) => (typeof r[c.key] === "number" ? (r[c.key] as number) : 0)));
    }
    return m;
  }, [rows, columns]);

  const q = query.trim().toLowerCase();
  const sortField = columns.find((c) => c.key === sort.key)?.sortKey ?? sort.key;
  const visible = rows
    .filter((r) => !hideFormer || r.in_clan)
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.player_tag.toLowerCase().includes(q))
    .sort((a, b) => {
      const av = a[sortField];
      const bv = b[sortField];
      // Empty values always sink to the bottom.
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), undefined, { sensitivity: "base" });
      return sort.desc ? -cmp : cmp;
    });

  const formerCount = rows.filter((r) => !r.in_clan).length;

  function downloadCsv() {
    const header = ["Player", "Tag", ...(showTh ? ["TH"] : []), ...columns.map((c) => c.label)];
    const lines = visible.map((r) =>
      [
        r.name,
        r.player_tag,
        ...(showTh ? [r.th == null ? "" : String(r.th)] : []),
        ...columns.map((c) => {
          const v = r[c.key];
          if (v == null) return "";
          if (c.format === "date" || c.format === "text") return fmt(v, c.format);
          return typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v);
        }),
      ]
        .map(csvField)
        .join(","),
    );
    const blob = new Blob([[header.map(csvField).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${csvName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const header = (key: string, label: string, title?: string, alignLeft = false, lowFirst = false) => (
    <th
      key={key}
      title={title}
      className={alignLeft ? "left" : undefined}
      aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        onClick={() =>
          setSort((s) => ({ key, desc: s.key === key ? !s.desc : key === "name" ? false : !lowFirst }))
        }
      >
        {label}
        <span className="arrow" aria-hidden>
          {sort.key === key ? (sort.desc ? "▼" : "▲") : ""}
        </span>
      </button>
    </th>
  );

  return (
    <div className="board-table">
      <div className="table-tools">
        <label className="search">
          <SearchIcon />
          <span className="sr-only">Search players</span>
          <input
            type="search"
            placeholder="Search players"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        {formerCount > 0 && (
          <label className="toggle">
            <input type="checkbox" checked={hideFormer} onChange={(e) => setHideFormer(e.target.checked)} />
            Hide {formerCount} former member{formerCount === 1 ? "" : "s"}
          </label>
        )}
        <button type="button" className="btn-ghost" onClick={downloadCsv}>
          <DownloadIcon /> Export CSV
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="rank">#</th>
              {header("name", "Player", undefined, true)}
              {columns.map((c) => header(c.key, c.label, c.title, false, c.lowFirst))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => (
              <tr key={r.player_tag} className={r.in_clan ? undefined : "former"}>
                <td className="rank">
                  <span className={`rank-num${i < 3 && !q ? ` medal medal-${i + 1}` : ""}`}>{i + 1}</span>
                </td>
                <td className="left">
                  <div className="player">
                    <Link className="pname" href={`/clan/${clanSlug}/player/${r.player_tag.replace(/^#/, "")}`}>
                      {r.name}
                    </Link>
                    {showTh && typeof r.th === "number" && r.th > 0 && (
                      <span className={`th-badge th-${TH_TIERS(r.th)}`}>TH{r.th}</span>
                    )}
                    {showRole && typeof r.role === "string" && r.role !== "member" && roleLabel(r.role) && (
                      <span className={`role-badge role-${r.role}`}>{roleLabel(r.role)}</span>
                    )}
                    {!r.in_clan && <span className="left-badge">left clan</span>}
                  </div>
                </td>
                {columns.map((c) => {
                  const v = r[c.key];
                  const cls =
                    c.tone === "warn" && typeof v === "number" && v > 0
                      ? "warn"
                      : c.tone === "gold"
                        ? "gold-amount"
                        : c.tone === "star"
                          ? "star"
                          : undefined;
                  const width = c.bar && typeof v === "number" && maxima[c.key] > 0 ? (v / maxima[c.key]) * 100 : null;
                  return (
                    <td key={c.key} className={cls}>
                      {c.format === "trophies" ? (
                        <span className="trophies">
                          {typeof r.league_icon === "string" && r.league_icon && (
                            <img src={r.league_icon} alt="" width={20} height={20} title={String(r.league_name ?? "")} />
                          )}
                          {fmt(v, "int")}
                        </span>
                      ) : width != null ? (
                        <span className="cell-bar">
                          <span className="cell-bar-fill" style={{ width: `${width}%` }} aria-hidden />
                          <span className="cell-bar-value">{fmt(v, c.format)}</span>
                        </span>
                      ) : (
                        fmt(v, c.format)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={columns.length + 2} className="no-match">
                  No players match “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
