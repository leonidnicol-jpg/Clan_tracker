import Link from "next/link";
import { Suspense } from "react";
import { BackIcon } from "@/app/components/icons";
import { Loading } from "@/app/components/ui";
import { heroImages } from "@/lib/heroes";
import { ClanHeader } from "./ClanHeader";
import { ClanNav } from "./ClanNav";

export default function ClanLayout({ children, params }: LayoutProps<"/clan/[tag]">) {
  const [leftImg, rightImg] = heroImages("clan");
  return (
    <>
      {/* Characters pinned to the far left / right edges of the screen */}
      {leftImg && <img src={leftImg} alt="" aria-hidden className="edge-char left" />}
      {rightImg && <img src={rightImg} alt="" aria-hidden className="edge-char right" />}
      <main className="clan">
        <Link href="/" className="back">
          <BackIcon /> All clans
        </Link>
        <Suspense fallback={<Loading label="Loading clan…" />}>
          <ClanHeader params={params} />
        </Suspense>
        <Suspense fallback={<nav className="clan-nav" aria-hidden />}>
          <ClanNav />
        </Suspense>
        <div className="clan-content">{children}</div>
      </main>
    </>
  );
}
