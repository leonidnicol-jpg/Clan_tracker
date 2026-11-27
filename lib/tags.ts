// Clan/player tags only use these characters.
const TAG_RE = /^[0289PYLQGRJCUV]{3,12}$/;

/** "#2pqu0lcjv" / "2PQUOLCJV" -> "#2PQU0LCJV", or null if it can't be a real tag. */
export function normalizeTag(input: string): string | null {
  const body = input.trim().toUpperCase().replace(/^#/, "").replace(/O/g, "0");
  return TAG_RE.test(body) ? `#${body}` : null;
}

/** "#2PQU0LCJV" -> "2PQU0LCJV" for use in URLs. */
export const tagToSlug = (tag: string) => tag.replace(/^#/, "");
