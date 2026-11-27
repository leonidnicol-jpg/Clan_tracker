import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getClanRow,
  getPeriods,
  liveActivity,
  raidStats,
  warStats,
  type Period,
  type WarScope,
} from "@/lib/stats";
import { heroImages } from "@/lib/heroes";
import { normalizeTag, tagToSlug } from "@/lib/tags";
import { StatsTable, type Column } from "./StatsTable";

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
  { key: "missed", label: "Missed", title: "Attacks not used in finished wars" },
  { key: "stars", label: "Stars" },
  { key: "avg_stars", label: "Avg ★", format: "dec2", title: "Stars per attack" },
  { key: "three_stars", label: "3★", title: "Three-star attacks" },
  { key: "avg_destruction", label: "Avg destr.", format: "pct", title: "Destruction per attack" },
];

const RAID_COLUMNS: Column[] = [
  { key: "weekends", label: "Weekends" },
  { key: "attacks", label: "Attacks" },
  {
    key: "missed",
    label: "Missed",
    title: "5 attacks per weekend, plus the 6th only if they unlocked it by destroying a district",
  },
  { key: "bonus_unlocked", label: "6th unlocked", title: "Weekends where they earned the bonus attack" },
  { key: "loot", label: "Capital gold" },
  { key: "avg_loot", label: "Gold / attack", format: "int" },
];

export default function ClanPage({ params, searchParams }: PageProps<"/clan/[tag]">) {
  const [leftImg, rightImg] = heroImages("clan");
  return (
    <>
      {/* Characters pinned to the far left / right edges of the screen */}
      {leftImg && <img src={leftImg} alt="" aria-hidden className="edge-char left" />}
      {rightImg && <img src={rightImg} alt="" aria-hidden className="edge-char right" />}
      <ClanMain params={params} searchParams={searchParams} />
    </>
  );
}

function ClanMain({ params, searchParams }: PageProps<"/clan/[tag]">) {
  return (
    <main className="clan">
      <Link href="/" className="back">
        ← All clans
      </Link>
      <Suspense fallback={<p className="muted">Loading clan…</p>}>
        <ClanView params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ClanView({ params, searchParams }: Pick<PageProps<"/clan/[tag]">, "params" | "searchParams">) {
  const { tag: slug } = await params;
  const sp = await searchParams;
  const tag = normalizeTag(decodeURIComponent(slug));
  const clan = tag ? getClanRow(tag) : undefined;
  if (!tag || !clan) notFound();

  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const view: View = one(sp.view) === "monthly" ? "monthly" : "lifetime";
  const cat: Cat = (CATS.find((c) => c.key === one(sp.cat))?.key ?? "regular") as Cat;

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
    return `/clan/${tagToSlug(tag)}?${q}`;
  };

  const live = liveActivity(tag);

  return (
    <>
      <header className="clan-head">
        {clan.badge_url && <img src={clan.badge_url} alt="" width={72} height={72} />}
        <div>
          <h1>{clan.name}</h1>
          <p className="muted">
            {clan.tag} · Level {clan.level} · {clan.member_count}/50 members · Tracking since{" "}
            {new Date(clan.added_at).toLocaleDateString("en-GB", { dateStyle: "medium" })}
          </p>
          <p className="muted small">
            {clan.last_polled_at
              ? `Last updated ${new Date(clan.last_polled_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`
              : "Waiting for first update…"}
          </p>
        </div>
      </header>

      {clan.last_error && <p className="notice warn-box">{clan.last_error}</p>}

      {(live.war || live.raid) && (
        <div className="live">
          {live.war && (
            <span>
              <strong>{live.war.type === "cwl" ? "CWL war" : "War"} in progress</strong> vs {live.war.opponent_name}:{" "}
              {live.war.clan_stars}★ – {live.war.opponent_stars}★, ends{" "}
              {new Date(live.war.end_time).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
            </span>
          )}
          {live.raid && (
            <span>
              <strong>Raid weekend in progress</strong>: {live.raid.total_loot.toLocaleString("en-US")} gold so far
            </span>
          )}
          <span className="muted small">Counted in stats once finished.</span>
        </div>
      )}

      <nav className="tabs" aria-label="Time range">
        <Link href={href({ view: "lifetime" })} className={view === "lifetime" ? "active" : ""}>
          Lifetime
        </Link>
        <Link href={href({ view: "monthly" })} className={view === "monthly" ? "active" : ""}>
          Monthly
        </Link>
      </nav>

      <nav className="subtabs" aria-label="Category">
        {CATS.map((c) => (
          <Link key={c.key} href={href({ cat: c.key })} className={cat === c.key ? "active" : ""}>
            {c.label}
          </Link>
        ))}
      </nav>

      {view === "monthly" && period && (
        <div className="period">
          <p className="muted small">Monthly stats reset each time CWL ends. The CWL that ends a period counts in it.</p>
          {periods.length > 1 && (
            <div className="period-list">
              {periods.map((p) => (
                <Link key={p.key} href={href({ period: p.key })} className={p.key === period.key ? "active" : ""}>
                  {p.label}
                </Link>
              ))}
            </div>
          )}
          {periods.length === 1 && <p className="small">{period.label}</p>}
        </div>
      )}

      {cat === "capital" ? <RaidSection tag={tag} period={period} /> : <WarSection tag={tag} scope={cat} period={period} />}
    </>
  );
}

function WarSection({ tag, scope, period }: { tag: string; scope: WarScope; period: Period | null }) {
  const { warCount, rows } = warStats(tag, scope, period);
  const what = scope === "cwl" ? "CWL war" : scope === "all" ? "war" : "clan war";
  const plural = (n: number) => `${what}${n === 1 ? "" : "s"}${scope === "all" ? " (regular + CWL)" : ""}`;
  return (
    <section>
      <p className="summary">
        {warCount} finished {plural(warCount)}
      </p>
      {rows.length ? (
        <StatsTable rows={rows as never} columns={WAR_COLUMNS} defaultSort="stars" showTh />
      ) : (
        <p className="empty">No finished {plural(2)} recorded in this range yet.</p>
      )}
    </section>
  );
}

function RaidSection({ tag, period }: { tag: string; period: Period | null }) {
  const { raidCount, untrackedRosterCount, rows } = raidStats(tag, period);
  return (
    <section>
      <p className="summary">
        {raidCount} finished raid weekend{raidCount === 1 ? "" : "s"}
      </p>
      {untrackedRosterCount > 0 && (
        <p className="notice small">
          {untrackedRosterCount} weekend{untrackedRosterCount === 1 ? "" : "s"} happened before tracking started. For
          those, only members who raided are listed. Members who skipped them entirely aren't counted as missed.
        </p>
      )}
      {rows.length ? (
        <StatsTable rows={rows as never} columns={RAID_COLUMNS} defaultSort="loot" />
      ) : (
        <p className="empty">No finished raid weekends recorded in this range yet.</p>
      )}
    </section>
  );
}
