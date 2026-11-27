"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CoinIcon, ScrollIcon, TrophyIcon, UsersIcon } from "@/app/components/icons";

const ITEMS = [
  { key: "", label: "Leaderboard", icon: <TrophyIcon /> },
  { key: "wars", label: "War Log", icon: <ScrollIcon /> },
  { key: "raids", label: "Raid Weekends", icon: <CoinIcon /> },
  { key: "members", label: "Members", icon: <UsersIcon /> },
];

export function ClanNav() {
  const parts = usePathname().split("/"); // ["", "clan", slug, section?, ...]
  const slug = parts[2];
  const section = parts[3] ?? "";
  return (
    <nav className="clan-nav" aria-label="Clan sections">
      {ITEMS.map((item) => {
        const active = section === item.key;
        return (
          <Link
            key={item.key}
            href={`/clan/${slug}${item.key ? `/${item.key}` : ""}`}
            className={active ? "active" : undefined}
            aria-current={active ? "page" : undefined}
          >
            {item.icon}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
