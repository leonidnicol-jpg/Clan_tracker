import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ColumnChart } from "@/app/components/ColumnChart";
import { BackIcon, CoinIcon, ShieldIcon, StarIcon, SwordsIcon, TrophyIcon } from "@/app/components/icons";
import { ClanBadge, Loading, ResultBadge, RoleBadge, SectionHead, Stars, StatTile, ThBadge } from "@/app/components/ui";
import { resolveClan } from "@/lib/clan-route";
import { fmtCompact, fmtDate, fmtDateShort, fmtDec, fmtInt, fmtPct, fmtRange } from "@/lib/format";
import { getPeriods, playerIdentity, playerRaids, playerWars, raidStats, warResult, warStats } from "@/lib/stats";
import { normalizeTag } from "@/lib/tags";

export default function PlayerPage({ params }: PageProps<"/clan/[tag]/player/[player]">) {
  return (
    <Suspense fallback={<Loading label="Loading player…" />}>
      <Player params={params} />
    </Suspense>
  );
}

async function Player({ params }: Pick<PageProps<"/clan/[tag]/player/[player]">, "params">) {
  const { tag, slug } = await resolveClan(params);
  const { player } = await params;
  const playerTag = normalizeTag(decodeURIComponent(player));
  const who = playerTag ? playerIdentity(tag, playerTag) : undefined;
  if (!playerTag || !who) notFound();

  const current = getPeriods(tag)[0];
  const life = warStats(tag, "all", null).rows.find((r) => r.player_tag === playerTag);
  const month = warStats(tag, "all", current).rows.find((r) => r.player_tag === playerTag);
  const raidLife = raidStats(tag, null).rows.find((r) => r.player_tag === playerTag);
  const wars = playerWars(tag, playerTag);
  const raids = playerRaids(tag, playerTag);
  const m = who.member;

  const finishedWars = wars.filter((w) => w.war.state === "warEnded");
  const starsChart = finishedWars.slice(0, 20).reverse();
  const goldChart = raids.filter((r) => r.state === "ended").slice(0, 12).reverse();
  const monthNote = (v: string) => (month ? `${v} this month` : undefined);

  return (
    <>
      <Link href={`/clan/${slug}`} className="crumb">
        <BackIcon /> Leaderboard
      </Link>

      <section className="player-hero">
        <div className="player-hero-main">
          <span className="player-th">{who.th ? `TH${who.th}` : "TH?"}</span>
          <div>
            <h1>{who.name}</h1>
            <p className="player-meta">
              <span className="mono">{playerTag}</span>
              {m ? <RoleBadge role={m.role} /> : <span className="left-badge">left clan</span>}
              {m?.exp_level ? <span>XP level {m.exp_level}</span> : null}
              {m?.trophies != null && (
                <span className="trophies">
                  {m.league_icon && <img src={m.league_icon} alt="" width={22} height={22} />}
                  {fmtInt(m.trophies)} trophies
                </span>
              )}
              {m && <span>{m.joined_at ? `Joined ${fmtDate(m.joined_at)}` : "Member since before tracking"}</span>}
            </p>
          </div>
        </div>
        {m && (m.donations != null || m.donations_received != null) && (
          <div className="player-donations">
            <span>
              <strong>{fmtInt(m.donations)}</strong> donated
            </span>
            <span>
              <strong>{fmtInt(m.donations_received)}</strong> received
            </span>
          </div>
        )}
      </section>

      <div className="tiles tiles-compact">
        <StatTile icon={<SwordsIcon />} label="Wars" value={fmtInt(life?.wars ?? 0)} note={monthNote(fmtInt(month?.wars))} />
        <StatTile
          icon={<StarIcon />}
          label="Avg stars"
          value={fmtDec(life?.avg_stars ?? null)}
          note={monthNote(fmtDec(month?.avg_stars ?? null))}
        />
        <StatTile
          icon={<TrophyIcon />}
          label="Hit rate"
          value={fmtPct(life?.hit_rate ?? null, 0)}
          note={life?.same_th_attacks ? `${life.same_th_attacks} same-TH attacks` : "No same-TH attacks yet"}
        />
        <StatTile
          icon={<ShieldIcon />}
          label="Missed attacks"
          value={fmtInt(life?.missed ?? 0)}
          tone={(life?.missed ?? 0) > 0 ? "bad" : "good"}
          note={monthNote(fmtInt(month?.missed ?? 0))}
        />
        <StatTile
          icon={<ShieldIcon />}
          label="Def. ★ against"
          value={fmtDec(life?.def_avg_stars ?? null)}
          note={life?.defenses ? `${life.defenses} defenses` : undefined}
        />
        <StatTile
          icon={<CoinIcon />}
          label="Capital gold"
          value={fmtCompact(raidLife?.loot ?? 0)}
          note={raidLife ? `${fmtInt(raidLife.avg_loot_weekend)} per weekend` : undefined}
        />
      </div>

      <div className="chart-pair">
        <ColumnChart
          title="Stars per war"
          subtitle={`Last ${starsChart.length} finished wars, oldest to newest`}
          points={starsChart.map((w) => ({
            key: String(w.war.id),
            label: fmtDateShort(w.war.end_time),
            value: w.stars,
            detail: `${w.stars} star${w.stars === 1 ? "" : "s"} from ${w.attacks_used}/${w.war.attacks_per_member} attacks`,
            context: `vs ${w.war.opponent_name ?? w.war.opponent_tag}${w.war.type === "cwl" ? " · CWL" : ""}`,
          }))}
          format={(v) => String(v)}
          integer
          tableNote="Every war is listed below."
        />
        <ColumnChart
          title="Capital gold per weekend"
          subtitle={`Last ${goldChart.length} finished weekends`}
          points={goldChart.map((r) => ({
            key: String(r.id),
            label: fmtDateShort(r.start_time),
            value: r.loot,
            detail: `${fmtInt(r.loot)} capital gold`,
            context: `${r.attacks}/${r.attack_limit + r.bonus_attack_limit} attacks · ${fmtRange(r.start_time, r.end_time)}`,
          }))}
          format={fmtCompact}
          integer
          tableNote="Every weekend is listed below."
        />
      </div>

      <SectionHead icon={<SwordsIcon />} title="War history" />
      {wars.length === 0 ? (
        <p className="empty">No wars recorded for this player yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th className="left">Result</th>
                <th className="left">Opponent</th>
                <th className="left">Attacks</th>
                <th className="left">Defense</th>
                <th>Stars</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {wars.map((w) => {
                const ended = w.war.state === "warEnded";
                const missed = ended ? Math.max(w.war.attacks_per_member - w.attacks_used, 0) : 0;
                const bestDef = w.defenses.reduce<(typeof w.defenses)[number] | null>(
                  (b, a) => (!b || a.stars > b.stars || (a.stars === b.stars && a.destruction > b.destruction) ? a : b),
                  null,
                );
                return (
                  <tr key={w.war.id}>
                    <td className="left">
                      <ResultBadge result={warResult(w.war)} compact />
                    </td>
                    <td className="left">
                      <Link href={`/clan/${slug}/wars/${w.war.id}`} className="opponent">
                        <ClanBadge src={w.war.opponent_badge} size={24} />
                        <span>{w.war.opponent_name ?? w.war.opponent_tag}</span>
                        {w.war.type === "cwl" && <span className="type-chip">CWL</span>}
                      </Link>
                    </td>
                    <td className="left">
                      <div className="hits">
                        {w.attacks.map((a, i) => (
                          <span key={i} className="hit">
                            <span className="hit-target">#{a.defender_pos ?? "?"}</span>
                            <ThBadge th={a.defender_th} />
                            <Stars stars={a.stars} />
                            <span className="hit-pct">{Math.round(a.destruction)}%</span>
                          </span>
                        ))}
                        {w.attacks.length === 0 && w.attacks_used > 0 && (
                          <span className="hit">
                            {w.attacks_used} attack{w.attacks_used === 1 ? "" : "s"}
                          </span>
                        )}
                        {Array.from({ length: missed }, (_, i) => (
                          <span key={`m${i}`} className="hit hit-missed">
                            Missed
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="left">
                      {bestDef ? (
                        <span className="defense">
                          <Stars stars={bestDef.stars} />
                          <span className="hit-pct">{Math.round(bestDef.destruction)}%</span>
                        </span>
                      ) : (
                        <span className="muted small">{w.attacks.length || w.defenses.length ? "Not attacked" : "–"}</span>
                      )}
                    </td>
                    <td className="star">{w.stars}</td>
                    <td className="muted-cell">{fmtDate(w.war.end_time)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <SectionHead icon={<CoinIcon />} title="Raid weekends" />
      {raids.length === 0 ? (
        <p className="empty">No raid weekends recorded for this player yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th className="left">Weekend</th>
                <th>Attacks</th>
                <th>Capital gold</th>
                <th>Gold / attack</th>
              </tr>
            </thead>
            <tbody>
              {raids.map((r) => {
                const limit = r.attack_limit + r.bonus_attack_limit;
                const missed = r.state === "ended" && r.attacks < limit;
                return (
                  <tr key={r.id}>
                    <td className="left">
                      {fmtRange(r.start_time, r.end_time)}
                      {r.state === "ongoing" && <span className="state-chip ongoing">Ongoing</span>}
                      {r.bonus_attack_limit > 0 && (
                        <span className="bonus-chip" title="Unlocked the 6th attack">
                          +1
                        </span>
                      )}
                    </td>
                    <td className={missed ? "warn" : undefined}>
                      {r.attacks}/{limit}
                    </td>
                    <td className="gold-amount">{fmtInt(r.loot)}</td>
                    <td>{r.attacks ? fmtInt(r.loot / r.attacks) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
