import type { ReactNode } from "react";
import type { WarResult } from "@/lib/stats";
import { roleLabel } from "@/lib/format";
import { ClockIcon, ShieldIcon, SolidStar, SwordsIcon } from "./icons";

/** Stat plaque: label, value and an optional note. Values use proportional figures. */
export function StatTile({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon?: ReactNode;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "good" | "bad";
}) {
  return (
    <div className={`tile${tone ? ` tile-${tone}` : ""}`}>
      <div className="tile-label">
        {icon && <span className="tile-icon">{icon}</span>}
        {label}
      </div>
      <div className="tile-value">{value}</div>
      {note && <div className="tile-note">{note}</div>}
    </div>
  );
}

const RESULT: Record<WarResult, { label: string; icon: ReactNode }> = {
  win: { label: "Victory", icon: <SwordsIcon /> },
  loss: { label: "Defeat", icon: <ShieldIcon /> },
  draw: { label: "Draw", icon: <ShieldIcon /> },
  live: { label: "Battle day", icon: <SwordsIcon /> },
  prep: { label: "Preparation", icon: <ClockIcon /> },
};

const LETTER: Partial<Record<WarResult, string>> = { win: "W", loss: "L", draw: "D" };

/** Status badge: always icon + word (or W/L/D letter), never colour alone. */
export function ResultBadge({ result, compact }: { result: WarResult; compact?: boolean }) {
  const r = RESULT[result];
  if (compact) {
    return (
      <span className={`result result-${result} result-compact`} title={r.label}>
        {LETTER[result] ?? r.icon}
        <span className="sr-only">{r.label}</span>
      </span>
    );
  }
  return (
    <span className={`result result-${result}`}>
      {r.icon}
      {r.label}
    </span>
  );
}

/** Town Hall badge, tinted by tier. The text always carries the level. */
export function ThBadge({ th }: { th: number | null | undefined }) {
  if (!th) return null;
  const tier = th >= 17 ? "t17" : th >= 15 ? "t15" : th >= 13 ? "t13" : th >= 11 ? "t11" : th >= 9 ? "t9" : "t1";
  return (
    <span className={`th-badge th-${tier}`} title={`Town Hall ${th}`}>
      TH{th}
    </span>
  );
}

export function RoleBadge({ role }: { role: string | null | undefined }) {
  const label = roleLabel(role);
  if (!label || role === "member") return null;
  return <span className={`role-badge role-${role}`}>{label}</span>;
}

/** 0–3 stars for one attack. */
export function Stars({ stars, max = 3, label }: { stars: number; max?: number; label?: string }) {
  return (
    <span className="stars" role="img" aria-label={label ?? `${stars} of ${max} stars`}>
      {Array.from({ length: max }, (_, i) => (
        <SolidStar key={i} filled={i < stars} />
      ))}
    </span>
  );
}

/** Thin meter: fill on a lighter track of the same hue (0–100). */
export function Meter({ value, label }: { value: number; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <span className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label}>
      <span className="meter-fill" style={{ width: `${v}%` }} />
    </span>
  );
}

export function ClanBadge({ src, size = 40, alt = "" }: { src: string | null | undefined; size?: number; alt?: string }) {
  if (!src) {
    return (
      <span className="badge-fallback" style={{ width: size, height: size }} aria-hidden>
        <ShieldIcon />
      </span>
    );
  }
  return <img src={src} alt={alt} width={size} height={size} className="clan-badge" />;
}

/** Decorative divider: a carved line with runes in the middle. */
export function RuneDivider({ runes = "ᚠ ᚱ ᛟ ᚦ" }: { runes?: string }) {
  return (
    <div className="rune-divider" aria-hidden>
      <span className="rune-line" />
      <span className="rune-glyphs">{runes}</span>
      <span className="rune-line" />
    </div>
  );
}

export function SectionHead({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="section-head">
      <h2>
        {icon && <span className="section-icon">{icon}</span>}
        {title}
      </h2>
      {children && <div className="section-aside">{children}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <span className="loading-rune" aria-hidden>
        ᛟ
      </span>
      {label}
    </div>
  );
}
