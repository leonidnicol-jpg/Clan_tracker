export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Don't poll while `next build` prerenders pages.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.COC_API_TOKEN) {
    console.warn("[clan-tracker] COC_API_TOKEN is not set; background tracking is off. See README.");
    return;
  }
  const { startPoller } = await import("./lib/tracker");
  startPoller();
}
