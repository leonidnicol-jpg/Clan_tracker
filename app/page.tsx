import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { CoinIcon, ScrollIcon, SwordsIcon, TrophyIcon, UsersIcon } from "@/app/components/icons";
import { ClanBadge, RuneDivider } from "@/app/components/ui";
import { fmtInt } from "@/lib/format";
import { heroImages } from "@/lib/heroes";
import { clanInfo, listClans } from "@/lib/stats";
import { tagToSlug } from "@/lib/tags";
import { AddClanForm } from "./AddClanForm";

const FEATURES = [
  {
    icon: <TrophyIcon />,
    title: "Leaderboards",
    text: "Stars, hit rate, missed attacks and defense, for all time or month by month.",
  },
  {
    icon: <ScrollIcon />,
    title: "War log",
    text: "Every war and CWL round, attack by attack, with who still has to hit.",
  },
  {
    icon: <CoinIcon />,
    title: "Raid weekends",
    text: "Capital gold and attacks per member. The 6th attack only counts if it was unlocked.",
  },
  {
    icon: <UsersIcon />,
    title: "Members",
    text: "Roster, donations, and a log of who joined and who left.",
  },
];

export default function Home() {
  return (
    <div className="home-stage">
      <Suspense fallback={<div className="hero-slot left" />}>
        <Hero side="left" />
      </Suspense>
      <main className="home">
        <section className="home-hero">
          <RuneDivider runes="ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ" />
          <h1>Clan Tracker</h1>
          <p className="lede">War, CWL and Clan Capital stats for every member of your clan.</p>
          <AddClanForm />
          <p className="hint">Your clan tag is under the clan name in-game, for example #2PQU0LCJV.</p>
        </section>

        <ul className="features">
          {FEATURES.map((f) => (
            <li key={f.title} className="feature">
              <span className="feature-icon">{f.icon}</span>
              <h2>{f.title}</h2>
              <p>{f.text}</p>
            </li>
          ))}
        </ul>

        <Suspense fallback={null}>
          <TrackedClans />
        </Suspense>
      </main>
      <Suspense fallback={<div className="hero-slot right" />}>
        <Hero side="right" />
      </Suspense>
    </div>
  );
}

async function Hero({ side }: { side: "left" | "right" }) {
  await connection();
  return (
    <div className={`hero-slot ${side}`}>
      {heroImages(side)
        .slice(0, 2)
        .map((src, i) => (
          <img key={src} src={src} alt="" className={i === 0 ? "hero-main" : "hero-sidekick"} />
        ))}
    </div>
  );
}

async function TrackedClans() {
  await connection();
  const clans = listClans();
  if (!clans.length) return null;
  return (
    <section className="tracked">
      <h2 className="sky-heading">
        <SwordsIcon /> Tracked clans
      </h2>
      <ul className="clan-cards">
        {clans.map((c) => {
          const info = clanInfo(c);
          return (
            <li key={c.tag}>
              <Link href={`/clan/${tagToSlug(c.tag)}`} className="clan-card">
                <ClanBadge src={c.badge_url} size={56} />
                <span className="clan-card-text">
                  <span className="clan-card-name">{c.name}</span>
                  <span className="clan-card-meta">
                    <span className="mono">{c.tag}</span> · Level {c.level} · {c.member_count}/50
                  </span>
                  {info?.warWins != null && (
                    <span className="clan-card-meta">
                      {fmtInt(info.warWins)} war wins{info.warLeague ? ` · ${info.warLeague}` : ""}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
