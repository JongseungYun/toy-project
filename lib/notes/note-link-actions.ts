"use server";

import { getMessages } from "@/lib/i18n/server";
import { createClient, currentUser } from "@/lib/supabase/server";
import { displayTitle } from "./display";
import { listAllFolders } from "./folders";
import { linkedNoteId } from "./note-link";
import { listBacklinkSources, listNotes } from "./queries";
import { resolveSort } from "./sort";

async function describeNotes(currentId: string, result: ReturnType<typeof listBacklinkSources>) {
  const [notes, folders, { t }] = await Promise.all([
    result,
    listAllFolders(),
    getMessages(),
  ]);
  if (!notes.ok || !folders.ok) return null;
  const paths = new Map(folders.data.map(folder => [folder.id, folder.label]));
  return notes.data.filter(note => note.id !== currentId).map(note => ({
    id: note.id,
    title: displayTitle(note, t),
    format: note.format,
    folder: paths.get(note.folderId ?? "") ?? t.library.root,
  }));
}

export async function listLinkTargets(currentId: string) {
  return describeNotes(currentId, listNotes(resolveSort({}), null, "all"));
}

export async function listBacklinks(currentId: string) {
  return describeNotes(currentId, listBacklinkSources(currentId));
}

// 삭제·휴지통·다른 계정의 노트를 구분하지 않고, 본문은 이동한 뒤에만 읽는다.
export async function canOpenNoteLink(href: string) {
  const id = linkedNoteId(href);
  const user = await currentUser();
  if (!id || !user) return false;
  const db = await createClient();
  const { data, error } = await db.from("notes").select("id")
    .eq("id", id).eq("owner_id", user.id).is("deleted_at", null).maybeSingle();
  return error ? null : !!data;
}
