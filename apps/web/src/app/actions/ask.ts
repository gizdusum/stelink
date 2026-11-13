"use server";

import type { ActionResult } from "@/lib/payment-view";
import { getDb } from "@/server/db";
import { answerAsk, type AskAnswer } from "@/server/domain/ask";
import { requireViewer } from "@/server/session";

/** Plain-language search for the console globe. Reads only; nothing is stored. */
export async function askAction(text: string): Promise<ActionResult<AskAnswer>> {
  const viewer = await requireViewer("/console");
  const query = typeof text === "string" ? text.trim().slice(0, 200) : "";
  if (query.length < 2) return { ok: false, message: "Type what you are looking for, for example: developer jobs in Los Angeles." };
  try {
    return { ok: true, data: await answerAsk(await getDb(), viewer.id, query) };
  } catch (error) {
    console.error("ask failed", error);
    return { ok: false, message: "The search did not work just now. Try again." };
  }
}
