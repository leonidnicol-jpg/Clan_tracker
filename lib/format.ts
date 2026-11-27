// Pure formatting helpers, safe on server and client.
// Dates are always formatted in UTC so server-rendered HTML matches the browser.

const UTC = { timeZone: "UTC" } as const;

export const fmtInt = (n: number | null | undefined) =>
  n == null ? "–" : Math.round(n).toLocaleString("en-US");

export function fmtCompact(n: number | null | undefined) {
  if (n == null) return "–";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (abs >= 10_000) return `${Math.round(n / 1000)}K`;
  if (abs >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(n));
}

export const fmtDec = (n: number | null | undefined, digits = 2) => (n == null ? "–" : n.toFixed(digits));

export const fmtPct = (n: number | null | undefined, digits = 1) => (n == null ? "–" : `${n.toFixed(digits)}%`);

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...UTC });

export const fmtDateShort = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...UTC });

export const fmtDateTime = (iso: string) =>
  `${new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", ...UTC })} UTC`;

/** "27–30 Nov" or "30 Nov – 2 Dec" */
export function fmtRange(startIso: string, endIso: string) {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const sameMonth = s.getUTCMonth() === e.getUTCMonth();
  return sameMonth
    ? `${s.getUTCDate()}–${fmtDateShort(endIso)}`
    : `${fmtDateShort(startIso)} – ${fmtDateShort(endIso)}`;
}

/** "in 5h 12m", "3d 4h ago" */
export function relTime(iso: string, now = Date.now()) {
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  const m = Math.floor(abs / 60_000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  const text = d >= 1 ? `${d}d ${h % 24}h` : h >= 1 ? `${h}h ${m % 60}m` : `${Math.max(m, 1)}m`;
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}

export function seasonLabel(season: string) {
  const [y, m] = season.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", ...UTC });
}

export function roleLabel(role: string | null | undefined) {
  switch (role) {
    case "leader":
      return "Leader";
    case "coLeader":
      return "Co-leader";
    case "admin":
      return "Elder";
    case "member":
      return "Member";
    default:
      return null;
  }
}

/** Sort weight so leaders come first. */
export const roleRank = (role: string | null | undefined) =>
  ({ leader: 0, coLeader: 1, admin: 2, member: 3 })[role ?? ""] ?? 4;

export const warFrequencyLabel = (f: string | null | undefined) =>
  ({
    always: "Always",
    moreThanOncePerWeek: "Twice a week",
    oncePerWeek: "Once a week",
    lessThanOncePerWeek: "Rarely",
    never: "Never",
    unknown: null,
  })[f ?? "unknown"] ?? null;
