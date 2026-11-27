"use client";

import { useActionState } from "react";
import { addClan, type AddClanState } from "./actions";

const initial: AddClanState = { error: null };

export function AddClanForm() {
  const [state, action, pending] = useActionState(addClan, initial);
  return (
    <form action={action} className="add-form">
      <label htmlFor="tag" className="sr-only">
        Clan tag
      </label>
      <input id="tag" name="tag" placeholder="#2PQU0LCJV" autoComplete="off" spellCheck={false} required />
      <button disabled={pending}>{pending ? "Loading clan…" : "Track clan"}</button>
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
