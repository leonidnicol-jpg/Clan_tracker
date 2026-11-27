import Link from "next/link";
import { connection } from "next/server";
import { CastleIcon, ClockIcon, CoinIcon, FlameIcon, MapPinIcon, ShieldIcon, SwordsIcon, UsersIcon } from "@/app/components/icons";
import { ClanBadge, ResultBadge, StatTile, ThBadge } from "@/app/components/ui";
import { fmtDate, fmtInt, fmtPct, relTime, warFrequencyLabel } from "@/lib/format";
import { clanInfo, getClanRow, liveActivity, warResult, type LiveRaid, type LiveWar } from "@/lib/stats";
import { normalizeTag, tagToSlug } from "@/lib/tags";

const CLAN_TYPE: Record<string, string> = {
  open: "Anyone can join",
  inviteOnly: "Invite only",
  closed: "Closed",
};

export async function ClanHeader({ params }: { params: Promise<{ tag: string }> }) {
  await connection(); // live data + relative times: render per request
  const { tag: raw } = await params;
  const tag = normalizeTag(decodeURIComponent(raw));
  const clan = tag ? getClanRow(tag) : undefined;
  if (!tag || !clan) return null; // the page itself shows the 404

  const info = clanInfo(clan);
  const live = liveActivity(tag);
  const slug = tagToSlug(tag);

  const meta = [
    info?.location && (
      <span key="loc">
        <MapPinIcon /> {info.location}
      </span>
    ),
    info?.type && CLAN_TYPE[info.type] && <span key="type">{CLAN_TYPE[info.type]}</span>,
    info?.requiredTownhall ? <span key="th">Min. TH{info.requiredTownhall}</span> : null,
    info?.chatLanguage && <span key="lang">{info.chatLanguage}</span>,
    warFrequencyLabel(info?.warFrequency) && <span key="freq">Wars: {warFrequencyLabel(info?.warFrequency)}</span>,
  ].filter(Boolean);

  const record =
    info?.warWins != null
      ? info.warLosses != null
        ? `${fmtInt(info.warWins)}–${fmtInt(info.warLosses)}–${fmtInt(info.warTies ?? 0)}`
        : `${fmtInt(info.warWins)} wins`
      : "–";

  return (
    <>
      <section className="clan-hero">
        <div className="clan-hero-main">
          <ClanBadge src={clan.badge_url} size={104} alt={`${clan.name} badge`} />
          <div className="clan-hero-text">
            <p className="eyebrow">
              Level {clan.level} clan · <span className="mono">{clan.tag}</span>
            </p>
            <h1>{clan.name}</h1>
            {info?.description && <p className="clan-desc">{info.description}</p>}
            {meta.length > 0 && <p className="clan-meta">{meta}</p>}
            {info?.labels && info.labels.length > 0 && (
              <p className="clan-labels">
                {info.labels.map((l) => (
                  <span key={l.name} className="label-chip">
                    {l.icon && <img src={l.icon} alt="" width={18} height={18} />}
                    {l.name}
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>

        <div className="tiles">
          <StatTile
            icon={<SwordsIcon />}
            label="War record"
            value={record}
            note={info?.warLosses != null ? "wins–losses–draws" : info?.isWarLogPublic === false ? "War log is private" : undefined}
          />
          <StatTile icon={<FlameIcon />} label="Win streak" value={fmtInt(info?.warWinStreak ?? null)} />
          <StatTile icon={<ShieldIcon />} label="War league" value={info?.warLeague ?? "–"} />
          <StatTile
            icon={<CastleIcon />}
            label="Capital Hall"
            value={info?.capitalHallLevel ? `Level ${info.capitalHallLevel}` : "–"}
            note={info?.capitalLeague ?? undefined}
          />
          <StatTile icon={<UsersIcon />} label="Members" value={`${clan.member_count ?? 0}/50`} />
        </div>

        <p className="clan-updated">
          <ClockIcon />
          {clan.last_polled_at ? `Updated ${relTime(clan.last_polled_at)}` : "Waiting for the first update…"} · Tracking
          since {fmtDate(clan.added_at)}
        </p>
      </section>

      {clan.last_error && <p className="notice warn-box">{clan.last_error}</p>}

      {(live.war || live.raid) && (
        <div className="live-grid">
          {live.war && <LiveWarCard war={live.war} clanName={clan.name} clanBadge={clan.badge_url} slug={slug} />}
          {live.raid && <LiveRaidCard raid={live.raid} slug={slug} />}
        </div>
      )}
    </>
  );
}

function LiveWarCard({ war, clanName, clanBadge, slug }: { war: LiveWar; clanName: string; clanBadge: string | null; slug: string }) {
  const prep = war.state === "preparation";
  const total = (war.team_size ?? 0) * war.attacks_per_member;
  return (
    <article className="live-card">
      <header className="live-head">
        <span className="pulse" aria-hidden />
        <ResultBadge result={warResult(war)} />
        <span className="live-type">{war.type === "cwl" ? "CWL round" : `${war.team_size}v${war.team_size} war`}</span>
        <span className="live-time">
          <ClockIcon />
          {prep && war.start_time ? `Battle starts ${relTime(war.start_time)}` : `Ends ${relTime(war.end_time)}`}
        </span>
      </header>
      <Link href={`/clan/${slug}/wars/${war.id}`} className="scoreline">
        <span className="side">
          <ClanBadge src={clanBadge} size={44} />
          <span className="side-name">{clanName}</span>
        </span>
        <span className="score">
          <span className="score-stars">
            {war.clan_stars ?? 0}
            <span className="score-sep">–</span>
            {war.opponent_stars ?? 0}
          </span>
          <span className="score-destr">
            {fmtPct(war.clan_destruction)} · {fmtPct(war.opponent_destruction)}
          </span>
        </span>
        <span className="side side-right">
          <span className="side-name">{war.opponent_name}</span>
          <ClanBadge src={war.opponent_badge} size={44} />
        </span>
      </Link>
      {!prep && (
        <>
          <p className="live-sub">
            {fmtInt(war.clan_attacks ?? 0)} of {fmtInt(total)} attacks used
          </p>
          {war.remaining.length > 0 ? (
            <details className="remaining">
              <summary>
                Still to attack <span className="count">{war.remaining.length}</span>
              </summary>
              <ul>
                {war.remaining.map((m) => (
                  <li key={m.player_tag}>
                    <span className="pos">{m.map_position ?? "–"}</span>
                    <Link href={`/clan/${slug}/player/${m.player_tag.replace(/^#/, "")}`}>{m.name}</Link>
                    <ThBadge th={m.th} />
                    <span className="left-count">{m.left} left</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <p className="live-sub done">Everyone has attacked.</p>
          )}
        </>
      )}
    </article>
  );
}

function LiveRaidCard({ raid, slug }: { raid: LiveRaid; slug: string }) {
  return (
    <article className="live-card">
      <header className="live-head">
        <span className="pulse" aria-hidden />
        <span className="result result-live">
          <CoinIcon /> Raid weekend
        </span>
        <span className="live-time">
          <ClockIcon />
          Ends {relTime(raid.end_time)}
        </span>
      </header>
      <div className="raid-live">
        <div>
          <span className="raid-live-value">{fmtInt(raid.total_loot)}</span>
          <span className="raid-live-label">capital gold so far</span>
        </div>
        <div>
          <span className="raid-live-value">{fmtInt(raid.attacks_used)}</span>
          <span className="raid-live-label">attacks used</span>
        </div>
      </div>
      {raid.remaining.length > 0 && (
        <details className="remaining">
          <summary>
            Still to attack <span className="count">{raid.remaining.length}</span>
          </summary>
          <ul>
            {raid.remaining.map((m) => (
              <li key={m.player_tag}>
                <Link href={`/clan/${slug}/player/${m.player_tag.replace(/^#/, "")}`}>{m.name}</Link>
                <span className="left-count">
                  {m.attacks}/{m.limit}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
