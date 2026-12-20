"use server";

import { revalidatePath } from "next/cache";
import { createClient, currentUser } from "@/lib/supabase/server";
import { tagFromParam } from "./tags";

export async function setNoteTag(noteId: string, value: string, attached: boolean) {
  const label = tagFromParam(value);
  if (!label || typeof attached !== "boolean") return false;
  try {
    const [user, supabase] = await Promise.all([currentUser(), createClient()]);
    if (!user) return false;
    const { data, error } = await supabase.rpc("set_note_tag", {
      target_note: noteId, label, attached,
    });
    if (error || !Array.isArray(data)) return false;
    revalidatePath("/", "layout");
    return true;
  } catch {
    return false;
  }
}
