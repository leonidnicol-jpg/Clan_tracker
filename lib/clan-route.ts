import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getClanRow } from "./stats";
import { normalizeTag, tagToSlug } from "./tags";

/**
 * Resolves the [tag] route param to a tracked clan, or shows the 404 page.
 * Also marks the caller as request-time: clan pages read live data and the current time.
 */
export async function resolveClan(params: Promise<{ tag: string }>) {
  await connection();
  const { tag: raw } = await params;
  const tag = normalizeTag(decodeURIComponent(raw));
  const clan = tag ? getClanRow(tag) : undefined;
  if (!tag || !clan) notFound();
  return { tag, slug: tagToSlug(tag), clan };
}
