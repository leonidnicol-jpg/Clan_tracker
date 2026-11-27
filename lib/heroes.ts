import fs from "node:fs";
import path from "node:path";

// Home page side images live in public/heroes/.
// Files named left-*.{webp,png,jpg} / right-*.{webp,png,jpg} are shown on that side,
// sorted by name (the first is the big one, the second sits in front of it).
// clan-* files decorate the clan page header.
// If a side has none, the built-in original SVG (left.svg / right.svg) is used.
// Official character renders must come from Supercell's Fan Kit
// (fankit.supercell.com) and must not be modified, per the Fan Content Policy.
const RASTER = /\.(webp|png|jpe?g)$/i;

export function heroImages(side: "left" | "right" | "clan"): string[] {
  const dir = path.join(process.cwd(), "public", "heroes");
  let files: string[] = [];
  try {
    files = fs
      .readdirSync(dir)
      .filter((f) => (f.startsWith(`${side}-`) || f.startsWith(`${side}.`)) && RASTER.test(f))
      .sort();
  } catch {}
  if (files.length) return files.map((f) => `/heroes/${f}`);
  return side === "clan" ? [] : [`/heroes/${side}.svg`];
}
