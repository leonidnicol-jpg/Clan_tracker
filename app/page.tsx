import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { heroImages } from "@/lib/heroes";
import { listClans } from "@/lib/stats";
import { tagToSlug } from "@/lib/tags";
import { AddClanForm } from "./AddClanForm";

export default function Home() {
  return (
    <div className="home-stage">
      <Suspense fallback={<div className="hero-slot left" />}>
        <Hero side="left" />
      </Suspense>
      <main className="home">
        <p className="runes" aria-hidden>
          ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ
        </p>
        <h1>Clan Tracker</h1>
        <p className="lede">
          Enter a Clash of Clans clan tag to track war, CWL and Clan Capital performance for every member.
          History is recorded from the moment a clan is added.
        </p>
        <AddClanForm />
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
      <h2>Tracked clans</h2>
      <ul>
        {clans.map((c) => (
          <li key={c.tag}>
            <Link href={`/clan/${tagToSlug(c.tag)}`}>
              {c.badge_url && <img src={c.badge_url} alt="" width={32} height={32} />}
              <span className="name">{c.name}</span>
              <span className="tag">{c.tag}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
