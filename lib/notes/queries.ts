import { cache } from "react";
import { createClient, currentUser } from "@/lib/supabase/server";
import { isShareToken } from "@/lib/notes/share";
import { isNoteFormat } from "@/lib/notes/types";
import type { ReadResult } from "@/lib/notes/read-result";
import { sortColumn, type ResolvedSort } from "@/lib/notes/sort";
import type {
  Note,
  NoteContent,
  NoteFormat,
  NoteSummary,
  WritableFormat,
} from "@/lib/notes/types";
import {
  matchRanges,
  normalizeSearchText,
  searchExcerpt,
  type NoteSearchResult,
} from "@/lib/notes/search";
import { searchableText } from "@/lib/notes/search-text";
import type { LibraryView } from "@/lib/notes/library-view";
import { hasTag } from "./tags";
import { linksToNote } from "./backlinks";
import { linkedNoteId, noteHref } from "./note-link";

interface NoteRow {
  id: string;
  folder_id: string | null;
  is_pinned: boolean;
  tags?: string[];
  background: unknown;
  share_token: string | null;
  format: Note["format"];
  title: string;
  preview: string;
  content: Note["content"];
  version: number;
  created_at: string;
  updated_at: string;
}

// 배경도 목록이 함께 읽는다. 좌측 목록의 썸네일이 노트와 같은 배경을 입는다.
const SUMMARY_COLUMNS =
  "id, format, title, preview, version, created_at, updated_at, background, folder_id, is_pinned";

export async function listNoteTags(): Promise<string[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_note_tags");
  return error || !Array.isArray(data) ? null : data;
}

export async function lastCreatedFormat(): Promise<WritableFormat | null> {
  const user = await currentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("notes").select("format")
    .eq("owner_id", user.id).is("deleted_at", null)
    .neq("format", "pdf")
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(1).maybeSingle();
  return isNoteFormat(data?.format) && data.format !== "pdf" ? data.format : null;
}

function toSummary(row: Omit<NoteRow, "content" | "share_token">): NoteSummary {
  return {
    id: row.id,
    format: row.format,
    title: row.title,
    preview: row.preview,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    background: row.background,
    folderId: row.folder_id,
    isPinned: row.is_pinned,
    tags: row.tags ?? [],
  };
}

/**
 * 지금 로그인한 사람의 노트 목록.
 * 소유자 제한은 RLS가 걸지만, 인덱스를 타도록 owner_id 조건도 함께 준다.
 */
export async function listNotes(
  sort: ResolvedSort,
  folderId: string | null = null,
  view: LibraryView = "folder",
  tag = "",
): Promise<ReadResult<NoteSummary[]>> {
  const user = await currentUser();
  if (!user) return { ok: false };

  const supabase = await createClient();
  const notes: NoteSummary[] = [];
  const pageSize = 200;
  let withTags = true;
  for (let offset = 0; ;) {
    let query = supabase
      .from("notes")
      .select(withTags ? `${SUMMARY_COLUMNS}, tags` : SUMMARY_COLUMNS)
      .eq("owner_id", user.id)
      .is("deleted_at", null);
    if (view === "folder")
      query = folderId
        ? query.eq("folder_id", folderId)
        : query.is("folder_id", null);
    if (view === "pinned") query = query.eq("is_pinned", true);
    const { data, error } = await query
      .order("is_pinned", { ascending: false })
      .order(sortColumn(sort.key), { ascending: sort.ascending })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1)
      .overrideTypes<Omit<NoteRow, "content" | "share_token">[], { merge: false }>();
    // 태그 열이 아직 없는 환경에서도 기존 노트 목록과 본문을 열 수 있어야 한다.
    if (withTags && error?.code === "42703" && !tag) {
      withTags = false;
      continue;
    }
    if (error || !data) return { ok: false };
    notes.push(...data.filter(row => !tag || hasTag(row.tags ?? [], tag)).map(toSummary));
    if (data.length < pageSize) return { ok: true, data: notes };
    offset += pageSize;
  }
}

export async function listBacklinkSources(
  noteId: string,
): Promise<ReadResult<Pick<NoteSummary, "id" | "format" | "title" | "preview" | "folderId">[]>> {
  const target = linkedNoteId(noteHref(noteId));
  const user = await currentUser();
  if (!target || !user) return { ok: false };

  const supabase = await createClient();
  const sources = [];
  const pageSize = 100;
  // 원문에 대상 UUID가 있는 후보만 읽고, 실제 링크 여부는 형식별 파서로 확인한다.
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("notes")
      .select("id, format, title, preview, folder_id, content")
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .neq("id", target)
      .in("format", ["doc", "markdown"])
      .or(`content->>html.ilike.*${target}*,content->>source.ilike.*${target}*`)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1)
      .overrideTypes<Pick<NoteRow, "id" | "format" | "title" | "preview" | "folder_id" | "content">[], { merge: false }>();
    if (error || !data) return { ok: false };
    for (const row of data) {
      if (!linksToNote(row.format, row.content ?? {}, target)) continue;
      sources.push({ id: row.id, format: row.format, title: row.title, preview: row.preview, folderId: row.folder_id });
    }
    if (data.length < pageSize) return { ok: true, data: sources };
  }
}

/** 모든 폴더의 서버 저장본을 검색한다. 본문 전체는 서버 안에서만 읽는다. */
export async function searchNotes(
  query: string,
): Promise<ReadResult<NoteSearchResult[]>> {
  const phrase = normalizeSearchText(query);
  if (!phrase) return { ok: true, data: [] };
  const user = await currentUser();
  if (!user) return { ok: false };
  const supabase = await createClient();
  const results: NoteSearchResult[] = [];
  const pageSize = 200;

  // Data API의 행 수 제한 때문에 첫 묶음에서만 찾지 않도록 끝까지 읽는다.
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from("notes")
      .select("id, format, title, content, folder_id, updated_at")
      .eq("owner_id", user.id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error || !data) return { ok: false };
    for (const row of data as Pick<
      NoteRow,
      "id" | "format" | "title" | "content" | "folder_id" | "updated_at"
    >[]) {
      const text = searchableText(row.format, row.content ?? {});
      const title = normalizeSearchText(row.title);
      if (
        !matchRanges(title, phrase).length &&
        !matchRanges(text, phrase).length
      )
        continue;
      results.push({
        id: row.id,
        format: row.format,
        title: title || text.slice(0, 60),
        folderId: row.folder_id,
        excerpt: searchExcerpt(text, phrase),
        updatedAt: row.updated_at,
      });
    }
    if (data.length < pageSize) break;
  }
  return { ok: true, data: results };
}

/**
 * 노트 하나를 본문까지 읽는다. 내 노트가 아니면 RLS가 걸러 null이 된다.
 * 휴지통에 있는 노트도 열리지 않는다. 되돌리기는 휴지통 화면에서 한다.
 * 조회 실패는 null과 구분해 화면이 없는 노트로 오인하지 않게 한다.
 *
 * 제목을 지을 때와 화면을 그릴 때 같은 노트를 각각 부르므로, 같은 요청 안에서는
 * 한 번만 읽는다.
 */
export const getNote = cache(
  async (id: string): Promise<ReadResult<Note | null>> => {
    const supabase = await createClient();
    const read = (columns: string) => supabase
      .from("notes")
      .select(columns)
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle<NoteRow & { owner_id: string }>();

    const columns = `${SUMMARY_COLUMNS}, content, share_token, owner_id`;
    const result = await read(`${columns}, tags`);
    const { data, error } = result.error?.code === "42703" ? await read(columns) : result;
    if (error) return { ok: false };
    if (!data) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        ...toSummary(data),
        ownerId: data.owner_id,
        content: data.content ?? {},
        folderId: data.folder_id ?? null,
        shareToken: data.share_token ?? null,
      },
    };
  },
);

/**
 * 링크로 열어 주는 노트. 편집에 필요한 것(version, 폴더, 소유자)은 담지 않는다.
 * 읽는 사람에게 필요한 만큼만 넘어온다.
 */
export interface SharedNote {
  id: string;
  format: NoteFormat;
  title: string;
  preview: string;
  content: NoteContent;
  background: unknown;
  updatedAt: string;
}

interface SharedRow {
  id: string;
  format: NoteFormat;
  title: string;
  preview: string;
  content: NoteContent | null;
  background: unknown;
  updated_at: string;
}

/**
 * 열쇠로 노트 하나를 읽는다. 공유를 끄지 않았고 휴지통에도 없는 노트만 나온다.
 *
 * 로그인하지 않은 사람도 부르므로 소유자 조건이 걸린 표를 바로 보지 않고,
 * 열쇠를 받아 그 한 행만 내주는 함수를 통해 읽는다.
 * supabase/migrations/0006_note_sharing.sql 참고.
 */
export async function getSharedNote(token: string): Promise<SharedNote | null> {
  if (!isShareToken(token)) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("shared_note", { token })
    .maybeSingle<SharedRow>();

  if (error || !data) return null;

  return {
    id: data.id,
    format: data.format,
    title: data.title,
    preview: data.preview,
    content: data.content ?? {},
    background: data.background,
    updatedAt: data.updated_at,
  };
}
