import Link from "next/link";
import { Suspense } from "react";
import { ColumnChart } from "@/app/components/ColumnChart";
import { ChevronIcon, FlameIcon, ShieldIcon, StarIcon, SwordsIcon, TrophyIcon } from "@/app/components/icons";
import { ClanBadge, Empty, Loading, Meter, ResultBadge, SectionHead, StatTile } from "@/app/components/ui";
import { resolveClan } from "@/lib/clan-route";
import { fmtDateShort, fmtDate, fmtInt, fmtPct, relTime, seasonLabel } from "@/lib/format";
import { warLog, warRecord, warResult, type WarScope } from "@/lib/stats";

const FILTERS: { key: WarScope; label: string }[] = [
  { key: "all", label: "All wars" },
  { key: "regular", label: "Clan Wars" },
  { key: "cwl", label: "CWL" },
];

export default function WarsPage({ params, searchParams }: PageProps<"/clan/[tag]/wars">) {
  return (
    <Suspense fallback={<Loading />}>
      <Wars params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Wars({ params, searchParams }: Pick<PageProps<"/clan/[tag]/wars">, "params" | "searchParams">) {
  const { tag, slug, clan } = await resolveClan(params);
  const sp = await searchParams;
  const raw = Array.isArray(sp.type) ? sp.type[0] : sp.type;
  const scope: WarScope = FILTERS.find((f) => f.key === raw)?.key ?? "all";

  const wars = warLog(tag, scope);
  const record = warRecord(wars);
  const finished = wars.filter((w) => w.state === "warEnded");
  const recent = finished.slice(0, 20).reverse(); // oldest -> newest for the chart
  const form = finished.slice(0, 10);

  let streak = 0;
  for (const w of finished) {
    if (warResult(w) !== "win") break;
    streak++;
  }

  return (
    <>
      <div className="filters">
        <nav className="chips" aria-label="War type">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={`/clan/${slug}/wars${f.key === "all" ? "" : `?type=${f.key}`}`}
              className={scope === f.key ? "active" : undefined}
            >
              {f.label}
            </Link>
          ))}
        </nav>
      </div>

      {wars.length === 0 ? (
        <Empty>No wars recorded yet. They appear here once the clan fights a war while it&apos;s being tracked.</Empty>
      ) : (
        <>
          <div className="tiles tiles-compact">
            <StatTile icon={<SwordsIcon />} label="Wars tracked" value={fmtInt(record.played)} />
            <StatTile
              icon={<TrophyIcon />}
              label="Record"
              value={`${record.wins}–${record.losses}–${record.draws}`}
              note="wins–losses–draws"
            />
            <StatTile icon={<StarIcon />} label="Win rate" value={fmtPct(record.winRate, 0)} />
            <StatTile icon={<ShieldIcon />} label="Avg destruction" value={fmtPct(record.avgDestruction)} />
            <StatTile icon={<FlameIcon />} label="Current streak" value={streak ? `${streak} win${streak === 1 ? "" : "s"}` : "–"} />
          </div>

          {form.length > 0 && (
            <div className="form-strip" aria-label="Recent results, newest first">
              <span className="form-label">Recent form</span>
              {form.map((w) => (
                <Link key={w.id} href={`/clan/${slug}/wars/${w.id}`} title={`vs ${w.opponent_name} · ${fmtDate(w.end_time)}`}>
                  <ResultBadge result={warResult(w)} compact />
                </Link>
              ))}
            </div>
          )}

          <ColumnChart
            title="Destruction per war"
            subtitle={`Last ${recent.length} finished wars, oldest to newest`}
            points={recent.map((w) => ({
              key: String(w.id),
              label: fmtDateShort(w.end_time),
              value: w.clan_destruction ?? 0,
              detail: `${fmtPct(w.clan_destruction)} destruction`,
              context: `vs ${w.opponent_name ?? w.opponent_tag} · ${w.clan_stars}–${w.opponent_stars} stars`,
            }))}
            format={(v) => `${Math.round(v)}%`}
            fixedMax={100}
            tableNote="Every war is listed in the table below."
          />

          <SectionHead icon={<SwordsIcon />} title="All wars" />
          <div className="table-wrap">
            <table className="war-table">
              <thead>
                <tr>
                  <th className="left">Result</th>
                  <th className="left">Opponent</th>
                  <th>Stars</th>
                  <th>Destruction</th>
                  <th>Attacks</th>
                  <th className="left">Type</th>
                  <th>Date</th>
                  <th aria-label="Details" />
                </tr>
              </thead>
              <tbody>
                {wars.map((w) => {
                  const result = warResult(w);
                  const total = (w.team_size ?? 0) * w.attacks_per_member;
                  return (
                    <tr key={w.id} className={`war-row war-${result}`}>
                      <td className="left">
                        <ResultBadge result={result} />
                      </td>
                      <td className="left">
                        <Link href={`/clan/${slug}/wars/${w.id}`} className="opponent">
                          <ClanBadge src={w.opponent_badge} size={28} />
                          <span>{w.opponent_name ?? w.opponent_tag}</span>
                        </Link>
                      </td>
                      <td className="score-cell">
                        <strong>{w.clan_stars ?? 0}</strong>
                        <span className="vs">–</span>
                        {w.opponent_stars ?? 0}
                      </td>
                      <td>
                        <span className="destr-cell">
                          <Meter value={w.clan_destruction ?? 0} label={`${clan.name} destruction`} />
                          {fmtPct(w.clan_destruction)}
                        </span>
                      </td>
                      <td>{total ? `${fmtInt(w.clan_attacks ?? 0)}/${total}` : fmtInt(w.clan_attacks)}</td>
                      <td className="left">
                        <span className="type-chip">
                          {w.type === "cwl" ? `CWL${w.cwl_season ? ` · ${seasonLabel(w.cwl_season)}` : ""}` : `${w.team_size}v${w.team_size}`}
                        </span>
                      </td>
                      <td className="muted-cell">
                        {w.state === "warEnded"
                          ? fmtDate(w.end_time)
                          : w.state === "inWar"
                            ? `Ends ${relTime(w.end_time)}`
                            : `Starts ${relTime(w.start_time ?? w.end_time)}`}
                      </td>
                      <td>
                        <Link href={`/clan/${slug}/wars/${w.id}`} className="row-link" aria-label={`War against ${w.opponent_name} details`}>
                          <ChevronIcon />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
