import Link from "next/link";
import { Suspense } from "react";
import { CoinIcon, JoinIcon, LeaveIcon, ShieldIcon, TrophyIcon, UsersIcon } from "@/app/components/icons";
import { Empty, Loading, SectionHead, StatTile, ThBadge } from "@/app/components/ui";
import { resolveClan } from "@/lib/clan-route";
import { fmtDate, fmtDec, fmtInt, relTime, roleRank } from "@/lib/format";
import { memberEvents, members } from "@/lib/stats";
import { StatsTable, type Column, type Row } from "../StatsTable";

const COLUMNS: Column[] = [
  { key: "role", label: "Role", format: "text", sortKey: "role_rank", lowFirst: true },
  { key: "trophies", label: "Trophies", format: "trophies" },
  { key: "exp_level", label: "XP level" },
  { key: "donations", label: "Donated", bar: true, title: "Troops donated this season" },
  { key: "donations_received", label: "Received", title: "Troops received this season" },
  { key: "ratio", label: "Ratio", format: "dec2", title: "Donated ÷ received" },
  { key: "joined_at", label: "Joined", format: "date", title: "When they joined, if it was after tracking started" },
];

export default function MembersPage({ params }: PageProps<"/clan/[tag]/members">) {
  return (
    <Suspense fallback={<Loading />}>
      <Members params={params} />
    </Suspense>
  );
}

async function Members({ params }: Pick<PageProps<"/clan/[tag]/members">, "params">) {
  const { tag, slug } = await resolveClan(params);
  const roster = members(tag);
  const events = memberEvents(tag);

  if (!roster.length) return <Empty>No roster data yet. It loads on the next update.</Empty>;

  const rows = roster.map((m) => ({
    ...m,
    in_clan: 1,
    role_rank: roleRank(m.role),
    ratio: m.donations != null && m.donations_received ? m.donations / m.donations_received : null,
  }));
  const ths = roster.map((m) => m.th ?? 0).filter(Boolean);
  const donated = roster.reduce((s, m) => s + (m.donations ?? 0), 0);
  const topDonor = roster.reduce<(typeof roster)[number] | null>(
    (b, m) => (!b || (m.donations ?? 0) > (b.donations ?? 0) ? m : b),
    null,
  );
  const joins30 = events.filter((e) => e.event === "join" && Date.parse(e.at) > Date.now() - 30 * 86_400_000).length;
  const leaves30 = events.filter((e) => e.event === "leave" && Date.parse(e.at) > Date.now() - 30 * 86_400_000).length;

  return (
    <>
      <div className="tiles tiles-compact">
        <StatTile icon={<UsersIcon />} label="Members" value={`${roster.length}/50`} />
        <StatTile icon={<ShieldIcon />} label="Average TH" value={fmtDec(ths.length ? ths.reduce((a, b) => a + b, 0) / ths.length : null, 1)} />
        <StatTile icon={<CoinIcon />} label="Donated this season" value={fmtInt(donated)} />
        <StatTile
          icon={<TrophyIcon />}
          label="Top donor"
          value={topDonor && topDonor.donations ? topDonor.name : "–"}
          note={topDonor && topDonor.donations ? `${fmtInt(topDonor.donations)} troops` : undefined}
        />
        <StatTile icon={<JoinIcon />} label="Last 30 days" value={`+${joins30} / −${leaves30}`} note="joined / left" />
      </div>

      <div className="members-layout">
        <div>
          <SectionHead icon={<UsersIcon />} title="Roster" />
          <StatsTable
            rows={rows as unknown as Row[]}
            columns={COLUMNS}
            defaultSort="trophies"
            clanSlug={slug}
            csvName={`${slug}-members`}
            showRole={false}
          />
        </div>
        <aside className="activity">
          <SectionHead icon={<JoinIcon />} title="Activity" />
          {events.length === 0 ? (
            <p className="muted small activity-empty">
              Nobody has joined or left since tracking started. Changes show up here.
            </p>
          ) : (
            <ol className="activity-list">
              {events.map((e) => (
                <li key={e.id} className={`activity-${e.event}`}>
                  <span className="activity-icon">{e.event === "join" ? <JoinIcon /> : <LeaveIcon />}</span>
                  <span className="activity-text">
                    <Link href={`/clan/${slug}/player/${e.player_tag.replace(/^#/, "")}`}>{e.name}</Link>
                    <ThBadge th={e.th} /> {e.event === "join" ? "joined" : "left"}
                  </span>
                  <time dateTime={e.at} title={fmtDate(e.at)}>
                    {relTime(e.at)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </>
  );
}
