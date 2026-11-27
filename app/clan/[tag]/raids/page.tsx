import Link from "next/link";
import { Suspense } from "react";
import { ColumnChart } from "@/app/components/ColumnChart";
import { CastleIcon, CoinIcon, ShieldIcon, SwordsIcon, TrophyIcon } from "@/app/components/icons";
import { Empty, Loading, SectionHead, StatTile } from "@/app/components/ui";
import { resolveClan } from "@/lib/clan-route";
import { fmtCompact, fmtDate, fmtInt, fmtRange, relTime } from "@/lib/format";
import { raidLog, raidMembersByRaid } from "@/lib/stats";

const count = (n: number | null, word: string) => (
  <span>
    <strong>{fmtInt(n)}</strong> {word}
    {n === 1 ? "" : "s"}
  </span>
);

export default function RaidsPage({ params }: PageProps<"/clan/[tag]/raids">) {
  return (
    <Suspense fallback={<Loading />}>
      <Raids params={params} />
    </Suspense>
  );
}

async function Raids({ params }: Pick<PageProps<"/clan/[tag]/raids">, "params">) {
  const { tag, slug } = await resolveClan(params);
  const raids = raidLog(tag);
  const membersBy = raidMembersByRaid(tag);

  if (!raids.length) {
    return <Empty>No raid weekends recorded yet. Clan Capital raids run Friday to Monday.</Empty>;
  }

  const ended = raids.filter((r) => r.state === "ended");
  const totalLoot = ended.reduce((s, r) => s + (r.total_loot ?? 0), 0);
  const bestWeekend = ended.reduce<(typeof ended)[number] | null>(
    (b, r) => (!b || (r.total_loot ?? 0) > (b.total_loot ?? 0) ? r : b),
    null,
  );
  const chartRaids = ended.slice(0, 12).reverse(); // oldest -> newest

  return (
    <>
      <div className="tiles tiles-compact">
        <StatTile icon={<CastleIcon />} label="Weekends tracked" value={fmtInt(ended.length)} />
        <StatTile icon={<CoinIcon />} label="Capital gold" value={fmtCompact(totalLoot)} note="all finished weekends" />
        <StatTile icon={<CoinIcon />} label="Per weekend" value={fmtInt(ended.length ? totalLoot / ended.length : null)} />
        <StatTile
          icon={<TrophyIcon />}
          label="Best weekend"
          value={fmtCompact(bestWeekend?.total_loot ?? null)}
          note={bestWeekend ? fmtRange(bestWeekend.start_time, bestWeekend.end_time) : undefined}
        />
      </div>

      <ColumnChart
        title="Capital gold per raid weekend"
        subtitle={`Last ${chartRaids.length} finished weekends, oldest to newest`}
        points={chartRaids.map((r) => ({
          key: String(r.id),
          label: fmtRange(r.start_time, r.end_time).replace(/ – .*/, ""),
          value: r.total_loot ?? 0,
          detail: `${fmtInt(r.total_loot)} capital gold`,
          context: `${fmtRange(r.start_time, r.end_time)} · ${fmtInt(r.participants)} raiders`,
        }))}
        format={fmtCompact}
        integer
        tableNote="Every weekend is listed below."
      />

      <SectionHead icon={<SwordsIcon />} title="Weekends" />
      <div className="raid-list">
        {raids.map((r, i) => {
          const list = membersBy.get(r.id) ?? [];
          const ongoing = r.state === "ongoing";
          return (
            <details key={r.id} className="raid-card" open={i === 0}>
              <summary>
                <span className="raid-when">
                  <span className="raid-dates">{fmtRange(r.start_time, r.end_time)}</span>
                  <span className={`state-chip ${ongoing ? "ongoing" : ""}`}>
                    {ongoing ? `Ongoing · ends ${relTime(r.end_time)}` : fmtDate(r.end_time).replace(/^\d+ /, "")}
                  </span>
                </span>
                <span className="raid-figures">
                  <span>
                    <strong>{fmtInt(r.total_loot)}</strong> gold
                  </span>
                  {count(r.attacks_used, "attack")}
                  {r.districts_destroyed != null && count(r.districts_destroyed, "district")}
                  {count(r.raids_completed, "raid")}
                  {count(r.participants, "raider")}
                  {!ongoing && r.missed > 0 && (
                    <span className="warn">
                      <strong>{fmtInt(r.missed)}</strong> missed
                    </span>
                  )}
                </span>
              </summary>
              {list.length === 0 ? (
                <p className="muted small raid-empty">
                  The API didn&apos;t include a member list for this weekend, so it only counts toward clan totals.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="raid-table">
                    <thead>
                      <tr>
                        <th className="rank">#</th>
                        <th className="left">Player</th>
                        <th>Attacks</th>
                        <th>Capital gold</th>
                        <th>Gold / attack</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((m, idx) => {
                        const limit = m.attack_limit + m.bonus_attack_limit;
                        const missed = !ongoing && m.attacks < limit;
                        return (
                          <tr key={m.player_tag} className={m.in_clan ? undefined : "former"}>
                            <td className="rank">{idx + 1}</td>
                            <td className="left">
                              <Link className="pname" href={`/clan/${slug}/player/${m.player_tag.replace(/^#/, "")}`}>
                                {m.name}
                              </Link>
                              {m.bonus_attack_limit > 0 && (
                                <span className="bonus-chip" title="Unlocked the 6th attack by destroying a district">
                                  +1
                                </span>
                              )}
                            </td>
                            <td className={missed ? "warn" : undefined}>
                              {m.attacks}/{limit}
                            </td>
                            <td className="gold-amount">{fmtInt(m.loot)}</td>
                            <td>{m.attacks ? fmtInt(m.loot / m.attacks) : "–"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {!r.roster_tracked && !ongoing && list.length > 0 && (
                <p className="muted small raid-empty">
                  <ShieldIcon />
                  {r.roster_estimated
                    ? "Before tracking started: members who didn't raid were filled in from the clan roster, so each counts as 5 missed attacks."
                    : "Before tracking started, so only members who raided are listed."}
                </p>
              )}
            </details>
          );
        })}
      </div>
    </>
  );
}
