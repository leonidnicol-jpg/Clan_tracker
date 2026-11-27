import Link from "next/link";
import { Suspense } from "react";
import { CoinIcon, ShieldIcon, StarIcon, SwordsIcon, TrophyIcon } from "@/app/components/icons";
import { Empty, Loading, StatTile, ThBadge } from "@/app/components/ui";
import { resolveClan } from "@/lib/clan-route";
import { fmtCompact, fmtDec, fmtInt, fmtPct } from "@/lib/format";
import { getPeriods, raidStats, warStats, type Period, type WarScope } from "@/lib/stats";
import { StatsTable, type Column, type Row } from "./StatsTable";

type View = "lifetime" | "monthly";
type Cat = "regular" | "cwl" | "all" | "capital";

const CATS: { key: Cat; label: string }[] = [
  { key: "regular", label: "Clan Wars" },
  { key: "cwl", label: "CWL" },
  { key: "all", label: "All Wars" },
  { key: "capital", label: "Clan Capital" },
];

const WAR_COLUMNS: Column[] = [
  { key: "wars", label: "Wars" },
  { key: "attacks", label: "Attacks" },
  { key: "missed", label: "Missed", title: "Attacks not used in finished wars", tone: "warn" },
  { key: "stars", label: "Stars", tone: "star", bar: true },
  { key: "avg_stars", label: "Avg ★", format: "dec2", title: "Stars per attack" },
  { key: "three_stars", label: "3★", title: "Three-star attacks" },
  {
    key: "hit_rate",
    label: "Hit rate",
    format: "pct0",
    title: "Share of attacks on same-Town-Hall bases that got 3 stars",
  },
  { key: "avg_destruction", label: "Avg destr.", format: "pct", title: "Destruction per attack" },
  {
    key: "def_avg_stars",
    label: "Def. ★",
    format: "dec2",
    lowFirst: true,
    title: "Stars the enemy got per attack on this player's base. Lower is better.",
  },
];

const RAID_COLUMNS: Column[] = [
  { key: "weekends", label: "Weekends" },
  { key: "attacks", label: "Attacks" },
  {
    key: "missed",
    label: "Missed",
    title: "5 attacks per weekend, plus the 6th only if they unlocked it by destroying a district",
    tone: "warn",
  },
  { key: "bonus_unlocked", label: "6th unlocked", title: "Weekends where they earned the bonus attack" },
  { key: "loot", label: "Capital gold", tone: "gold", bar: true },
  { key: "avg_loot", label: "Gold / attack" },
  { key: "avg_loot_weekend", label: "Gold / weekend" },
];

export default function LeaderboardPage({ params, searchParams }: PageProps<"/clan/[tag]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Leaderboard params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Leaderboard({ params, searchParams }: Pick<PageProps<"/clan/[tag]">, "params" | "searchParams">) {
  const { tag, slug } = await resolveClan(params);
  const sp = await searchParams;

  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const view: View = one(sp.view) === "monthly" ? "monthly" : "lifetime";
  const cat: Cat = CATS.find((c) => c.key === one(sp.cat))?.key ?? "regular";

  const periods = getPeriods(tag);
  const period: Period | null =
    view === "monthly" ? (periods.find((p) => p.key === one(sp.period)) ?? periods[0]) : null;

  const href = (next: Partial<{ view: View; cat: Cat; period: string }>) => {
    const q = new URLSearchParams();
    const v = next.view ?? view;
    q.set("view", v);
    q.set("cat", next.cat ?? cat);
    if (v === "monthly") {
      const p = next.period ?? (next.view ? undefined : period?.key);
      if (p && p !== "current") q.set("period", p);
    }
    return `/clan/${slug}?${q}`;
  };

  return (
    <>
      <div className="filters">
        <nav className="segmented" aria-label="Time range">
          <Link href={href({ view: "lifetime" })} className={view === "lifetime" ? "active" : undefined}>
            Lifetime
          </Link>
          <Link href={href({ view: "monthly" })} className={view === "monthly" ? "active" : undefined}>
            Monthly
          </Link>
        </nav>
        <nav className="chips" aria-label="Category">
          {CATS.map((c) => (
            <Link key={c.key} href={href({ cat: c.key })} className={cat === c.key ? "active" : undefined}>
              {c.label}
            </Link>
          ))}
        </nav>
      </div>

      {view === "monthly" && period && (
        <div className="period">
          <p className="period-note">Monthly stats reset each time CWL ends. The CWL that ends a period counts in it.</p>
          {periods.length > 1 ? (
            <div className="chips chips-small">
              {periods.map((p) => (
                <Link key={p.key} href={href({ period: p.key })} className={p.key === period.key ? "active" : undefined}>
                  {p.label}
                </Link>
              ))}
            </div>
          ) : (
            <p className="period-label">{period.label}</p>
          )}
        </div>
      )}

      {cat === "capital" ? (
        <RaidSection tag={tag} slug={slug} period={period} />
      ) : (
        <WarSection tag={tag} slug={slug} scope={cat} period={period} />
      )}
    </>
  );
}

function Podium({
  slug,
  rows,
  metric,
  format,
  unit,
}: {
  slug: string;
  rows: { player_tag: string; name: string; th?: number | null }[];
  metric: (r: never) => number;
  format: (n: number) => string;
  unit: string;
}) {
  const top = rows.filter((r) => metric(r as never) > 0).slice(0, 3);
  if (top.length < 2) return null;
  // Classic podium order: 2nd, 1st, 3rd.
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return (
    <ol className="podium" aria-label="Top 3">
      {order.map((r) => {
        const place = top.indexOf(r) + 1;
        return (
          <li key={r.player_tag} className={`podium-step place-${place}`}>
            <span className={`medal medal-${place}`}>{place}</span>
            <Link href={`/clan/${slug}/player/${r.player_tag.replace(/^#/, "")}`} className="podium-name">
              {r.name}
            </Link>
            {r.th ? <ThBadge th={r.th} /> : null}
            <span className="podium-value">{format(metric(r as never))}</span>
            <span className="podium-unit">{unit}</span>
          </li>
        );
      })}
    </ol>
  );
}

function WarSection({ tag, slug, scope, period }: { tag: string; slug: string; scope: WarScope; period: Period | null }) {
  const { warCount, rows } = warStats(tag, scope, period);
  const what = scope === "cwl" ? "CWL war" : scope === "all" ? "war" : "clan war";
  const plural = (n: number) => `${what}${n === 1 ? "" : "s"}`;

  const attacks = rows.reduce((s, r) => s + r.attacks, 0);
  const stars = rows.reduce((s, r) => s + r.stars, 0);
  const triples = rows.reduce((s, r) => s + r.three_stars, 0);
  const missed = rows.reduce((s, r) => s + r.missed, 0);
  const byStars = [...rows].sort((a, b) => b.stars - a.stars || (b.avg_stars ?? 0) - (a.avg_stars ?? 0));

  if (!rows.length) return <Empty>No finished {plural(2)} recorded in this range yet.</Empty>;

  return (
    <section>
      <div className="tiles tiles-compact">
        <StatTile icon={<SwordsIcon />} label={`${what[0].toUpperCase()}${plural(2).slice(1)}`} value={fmtInt(warCount)} />
        <StatTile icon={<StarIcon />} label="Stars" value={fmtInt(stars)} note={`${fmtDec(attacks ? stars / attacks : null)} per attack`} />
        <StatTile icon={<TrophyIcon />} label="3-star attacks" value={fmtInt(triples)} note={fmtPct(attacks ? (triples / attacks) * 100 : null, 0)} />
        <StatTile icon={<ShieldIcon />} label="Missed attacks" value={fmtInt(missed)} tone={missed > 0 ? "bad" : "good"} />
      </div>
      <Podium slug={slug} rows={byStars} metric={(r: { stars: number }) => r.stars} format={fmtInt} unit="stars" />
      <StatsTable
        rows={rows as unknown as Row[]}
        columns={WAR_COLUMNS}
        defaultSort="stars"
        clanSlug={slug}
        csvName={`${slug}-${scope}-${period ? period.key : "lifetime"}`}
      />
      <p className="table-note">
        Hit rate and Def. ★ use attack-by-attack data, recorded for wars tracked since this update.
      </p>
    </section>
  );
}

function RaidSection({ tag, slug, period }: { tag: string; slug: string; period: Period | null }) {
  const { raidCount, estimatedCount, noMemberCount, rows } = raidStats(tag, period);
  if (!rows.length) return <Empty>No finished raid weekends recorded in this range yet.</Empty>;

  const loot = rows.reduce((s, r) => s + r.loot, 0);
  const attacks = rows.reduce((s, r) => s + r.attacks, 0);
  const missed = rows.reduce((s, r) => s + r.missed, 0);
  const byLoot = [...rows].sort((a, b) => b.loot - a.loot);

  return (
    <section>
      <div className="tiles tiles-compact">
        <StatTile icon={<CoinIcon />} label="Raid weekends" value={fmtInt(raidCount)} />
        <StatTile icon={<CoinIcon />} label="Capital gold" value={fmtCompact(loot)} note={`${fmtInt(raidCount ? loot / raidCount : null)} per weekend`} />
        <StatTile icon={<SwordsIcon />} label="Attacks" value={fmtInt(attacks)} note={`${fmtInt(attacks ? loot / attacks : null)} gold each`} />
        <StatTile icon={<ShieldIcon />} label="Missed attacks" value={fmtInt(missed)} tone={missed > 0 ? "bad" : "good"} />
      </div>
      {estimatedCount > 0 && (
        <p className="notice small">
          {estimatedCount} weekend{estimatedCount === 1 ? "" : "s"} happened before tracking started. The API only lists
          members who raided, so everyone who was in the clan when tracking began is counted too: skipping a weekend
          counts as 5 missed attacks.
        </p>
      )}
      {noMemberCount > 0 && (
        <p className="notice small">
          {noMemberCount} older weekend{noMemberCount === 1 ? "" : "s"} came without a member list from the API, so{" "}
          {noMemberCount === 1 ? "it only counts" : "they only count"} toward clan totals.
        </p>
      )}
      <Podium slug={slug} rows={byLoot} metric={(r: { loot: number }) => r.loot} format={fmtCompact} unit="capital gold" />
      <StatsTable
        rows={rows as unknown as Row[]}
        columns={RAID_COLUMNS}
        defaultSort="loot"
        clanSlug={slug}
        csvName={`${slug}-capital-${period ? period.key : "lifetime"}`}
        showTh={false}
      />
    </section>
  );
}
