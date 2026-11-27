"use server";

import { redirect } from "next/navigation";
import { CocApiError, getClan } from "@/lib/coc";
import { getClanRow } from "@/lib/stats";
import { normalizeTag, tagToSlug } from "@/lib/tags";
import { pollClan, saveClan } from "@/lib/tracker";

export interface AddClanState {
  error: string | null;
}

export async function addClan(_prev: AddClanState, formData: FormData): Promise<AddClanState> {
  const tag = normalizeTag(String(formData.get("tag") ?? ""));
  if (!tag) return { error: "That doesn't look like a clan tag. Example: #2PQU0LCJV" };

  if (!getClanRow(tag)) {
    try {
      const clan = await getClan(tag);
      saveClan(clan, true);
      // First poll: grabs the current war, CWL, and the last ~10 raid weekends.
      await pollClan(tag, { clan });
    } catch (err) {
      if (err instanceof CocApiError && err.status === 404) return { error: `No clan found with tag ${tag}.` };
      return { error: err instanceof Error ? err.message : "Something went wrong talking to the API." };
    }
  }
  redirect(`/clan/${tagToSlug(tag)}`);
}
