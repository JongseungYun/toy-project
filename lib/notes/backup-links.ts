import type { BackupNote, BackupRevision, NoteBackup } from "./backup-types";
import { markdownLinks } from "./markdown-tree";
import { linkedNoteId } from "./note-link";

interface LinkPosition {
  id: string;
  offset: number;
}

function* documentLinks(html: string): Generator<LinkPosition> {
  // backupHtml을 통과한 문서에는 큰따옴표로 감싼 속성과 이스케이프된 본문만 있다.
  for (const match of html.matchAll(/<a\b[^>]*? href="(\/notes\/[\da-f-]+)"/gi)) {
    const id = linkedNoteId(match[1]);
    if (id) yield { id, offset: match.index + match[0].length - 1 - id.length };
  }
}

function* markdownDestinations(source: string): Generator<LinkPosition> {
  for (const node of markdownLinks(source)) {
    const id = linkedNoteId(node.url);
    if (!id || !node.position) continue;
    // 링크 문구·설명에 같은 주소가 있어도 목적지 안의 ID만 골라낸다.
    const start = (node.type === "link" ? node.children.at(-1)?.position?.end.offset : undefined)
      ?? node.position.start.offset;
    if (start === undefined) continue;
    const raw = source.slice(start, node.position.end.offset);
    const match = node.type === "link"
      ? /\]\(\s*<?(\/notes\/[\da-f-]+)/i.exec(raw)
      : /\]:\s*<?(\/notes\/[\da-f-]+)/i.exec(raw);
    if (match && linkedNoteId(match[1]) === id) {
      yield { id, offset: start + match.index + match[0].length - id.length };
    }
  }
}

/** ZIP의 원문을 보존한 채 DB가 새 ID를 넣을 위치만 복원 요청에서 분리한다. */
export function prepareRestoreLinks(manifest: NoteBackup) {
  const ids = new Map(manifest.notes.map(note => [note.id.toLowerCase(), note.id]));
  let hasLinks = false;
  function prepare(row: BackupNote | BackupRevision) {
    const { format, content } = row;
    if (format === "canvas" || format === "pdf") return row;
    const field = format === "doc" ? "html" : "source";
    const text = (content as Record<string, unknown>)[field];
    if (typeof text !== "string" || !/\/notes\//i.test(text)) return row;
    const positions = format === "doc" ? documentLinks(text) : markdownDestinations(text);
    const parts: string[] = [];
    let cursor = 0;
    for (const { id, offset } of positions) {
      const target = ids.get(id);
      if (!target) continue;
      parts.push(text.slice(cursor, offset), target);
      cursor = offset + id.length;
    }
    if (!parts.length) return row;
    parts.push(text.slice(cursor));
    hasLinks = true;
    return { ...row, content: { ...content, [field]: parts } };
  }
  const notes = manifest.notes.map(prepare);
  const revisions = manifest.revisions.map(prepare);
  // 이전 SQL에서 분리된 본문을 그대로 저장하지 않도록 전송 버전만 구분한다.
  return hasLinks ? { ...manifest, version: 2, notes, revisions } : manifest;
}
