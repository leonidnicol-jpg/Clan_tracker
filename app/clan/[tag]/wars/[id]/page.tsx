import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackIcon, ShieldIcon, SwordsIcon } from "@/app/components/icons";
import { ClanBadge, Loading, ResultBadge, SectionHead, Stars, ThBadge } from "@/app/components/ui";
import { resolveClan } from "@/lib/clan-route";
import { fmtDateTime, fmtInt, fmtPct, seasonLabel } from "@/lib/format";
import { getWar, warAttacks, warLineup, warResult, type AttackRow } from "@/lib/stats";

export default function WarDetailPage({ params }: PageProps<"/clan/[tag]/wars/[id]">) {
  return (
    <Suspense fallback={<Loading label="Loading war…" />}>
      <WarDetail params={params} />
    </Suspense>
  );
}

const playerHref = (slug: string, tag: string) => `/clan/${slug}/player/${tag.replace(/^#/, "")}`;

function best(list: AttackRow[]) {
  return list.reduce<AttackRow | null>(
    (b, a) => (!b || a.stars > b.stars || (a.stars === b.stars && a.destruction > b.destruction) ? a : b),
    null,
  );
}

function Hit({ a, slug }: { a: AttackRow; slug: string }) {
  const diff = a.attacker_th != null && a.defender_th != null ? a.defender_th - a.attacker_th : 0;
  return (
    <span className="hit">
      <span className="hit-target" title={a.defender_name ?? undefined}>
        #{a.defender_pos ?? "?"}
      </span>
      <ThBadge th={a.defender_th} />
      <Stars stars={a.stars} />
      <span className="hit-pct">{Math.round(a.destruction)}%</span>
      {diff !== 0 && <span className={`hit-flag ${diff < 0 ? "dip" : "reach"}`}>{diff < 0 ? "dip" : "reach"}</span>}
      <span className="sr-only"> on {a.defender_name}</span>
    </span>
  );
}

async function WarDetail({ params }: Pick<PageProps<"/clan/[tag]/wars/[id]">, "params">) {
  const { tag, slug, clan } = await resolveClan(params);
  const { id } = await params;
  const war = /^\d+$/.test(id) ? getWar(tag, Number(id)) : undefined;
  if (!war) notFound();

  const lineup = warLineup(war.id);
  const attacks = warAttacks(war.id);
  const hasDetail = attacks.length > 0;
  const result = warResult(war);
  const ended = war.state === "warEnded";
  const total = (war.team_size ?? lineup.length) * war.attacks_per_member;

  const attacksBy = new Map<string, AttackRow[]>();
  const defensesOn = new Map<string, AttackRow[]>();
  for (const a of attacks) {
    const map = a.side === "attack" ? attacksBy : defensesOn;
    const key = a.side === "attack" ? a.attacker_tag : a.defender_tag;
    map.set(key, [...(map.get(key) ?? []), a]);
  }

  return (
    <>
      <Link href={`/clan/${slug}/wars`} className="crumb">
        <BackIcon /> War log
      </Link>

      <section className={`scoreboard scoreboard-${result}`}>
        <div className="scoreboard-top">
          <ResultBadge result={result} />
          <span className="type-chip">
            {war.type === "cwl" ? `CWL${war.cwl_season ? ` · ${seasonLabel(war.cwl_season)}` : ""}` : "Clan War"} ·{" "}
            {war.team_size}v{war.team_size}
          </span>
          <span className="scoreboard-date">{ended ? `Ended ${fmtDateTime(war.end_time)}` : `Ends ${fmtDateTime(war.end_time)}`}</span>
        </div>
        <div className="scoreboard-main">
          <div className="sb-side">
            <ClanBadge src={clan.badge_url} size={84} />
            <span className="sb-name">{clan.name}</span>
          </div>
          <div className="sb-score">
            <div className="sb-stars">
              <span>{war.clan_stars ?? 0}</span>
              <span className="sb-sep">★</span>
              <span>{war.opponent_stars ?? 0}</span>
            </div>
            <div className="sb-destr">
              <span>{fmtPct(war.clan_destruction)}</span>
              <span className="muted">destruction</span>
              <span>{fmtPct(war.opponent_destruction)}</span>
            </div>
            <div className="sb-destr">
              <span>{fmtInt(war.clan_attacks ?? 0)}/{total}</span>
              <span className="muted">attacks</span>
              <span>{fmtInt(war.opponent_attacks ?? 0)}/{total}</span>
            </div>
          </div>
          <div className="sb-side">
            <ClanBadge src={war.opponent_badge} size={84} />
            <span className="sb-name">{war.opponent_name ?? war.opponent_tag}</span>
          </div>
        </div>
      </section>

      <SectionHead icon={<SwordsIcon />} title="Lineup">
        {!hasDetail && <span className="muted small">Attack-by-attack detail wasn&apos;t recorded for this war.</span>}
      </SectionHead>
      <div className="table-wrap">
        <table className="lineup-table">
          <thead>
            <tr>
              <th className="rank">#</th>
              <th className="left">Player</th>
              <th className="left">{war.attacks_per_member > 1 ? "Attacks" : "Attack"}</th>
              {hasDetail && <th className="left">Best attack against them</th>}
              <th>Stars</th>
            </tr>
          </thead>
          <tbody>
            {lineup.map((m) => {
              const mine = attacksBy.get(m.player_tag) ?? [];
              const against = defensesOn.get(m.player_tag) ?? [];
              const strongest = best(against);
              const missed = ended ? Math.max(war.attacks_per_member - m.attacks_used, 0) : 0;
              return (
                <tr key={m.player_tag} className={m.in_clan ? undefined : "former"}>
                  <td className="rank">{m.map_position ?? "–"}</td>
                  <td className="left">
                    <div className="player">
                      <Link className="pname" href={playerHref(slug, m.player_tag)}>
                        {m.name}
                      </Link>
                      <ThBadge th={m.th} />
                    </div>
                  </td>
                  <td className="left">
                    <div className="hits">
                      {hasDetail
                        ? mine.map((a, i) => <Hit key={i} a={a} slug={slug} />)
                        : m.attacks_used > 0 && (
                            <span className="hit">
                              {m.attacks_used} attack{m.attacks_used === 1 ? "" : "s"} ·{" "}
                              {fmtPct(m.attacks_used ? m.destruction_total / m.attacks_used : null)} avg
                            </span>
                          )}
                      {Array.from({ length: missed }, (_, i) => (
                        <span key={`m${i}`} className="hit hit-missed">
                          Missed
                        </span>
                      ))}
                      {!ended && m.attacks_used < war.attacks_per_member && (
                        <span className="hit hit-pending">{war.attacks_per_member - m.attacks_used} left</span>
                      )}
                    </div>
                  </td>
                  {hasDetail && (
                    <td className="left">
                      {strongest ? (
                        <span className="defense">
                          <Stars stars={strongest.stars} />
                          <span className="hit-pct">{Math.round(strongest.destruction)}%</span>
                          <span className="muted small">
                            {against.length} attack{against.length === 1 ? "" : "s"}
                          </span>
                        </span>
                      ) : (
                        <span className="muted small">Not attacked</span>
                      )}
                    </td>
                  )}
                  <td className="star">{m.stars}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {hasDetail && (
        <details className="attack-log">
          <summary>
            <ShieldIcon /> Full attack log <span className="count">{attacks.length}</span>
          </summary>
          <ol>
            {attacks.map((a, i) => (
              <li key={i} className={`log-${a.side}`}>
                <span className="log-order">{a.attack_order ?? i + 1}</span>
                <span className={`log-side ${a.side}`}>{a.side === "attack" ? clan.name : war.opponent_name}</span>
                <span className="log-who">
                  {a.side === "attack" ? (
                    <Link href={playerHref(slug, a.attacker_tag)}>{a.attacker_name}</Link>
                  ) : (
                    a.attacker_name
                  )}{" "}
                  <ThBadge th={a.attacker_th} />
                  <span className="muted"> → </span>#{a.defender_pos} {a.defender_name} <ThBadge th={a.defender_th} />
                </span>
                <Stars stars={a.stars} />
                <span className="hit-pct">{Math.round(a.destruction)}%</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
