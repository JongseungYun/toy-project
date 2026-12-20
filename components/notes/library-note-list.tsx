"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/components/i18n-provider";
import { format } from "@/lib/i18n/messages";
import { moveNotes } from "@/lib/notes/folder-actions";
import { noteHref, type LibraryView } from "@/lib/notes/library-view";
import type { ResolvedSort } from "@/lib/notes/sort";
import type { NoteSummary } from "@/lib/notes/types";
import { MoveFolderDialog } from "./move-folder-dialog";
import { NoteListItem } from "./note-list-item";

export function LibraryNoteList({ notes, folders, view, tag, sort, locale, backgroundUrls, activeNoteId }: {
  notes: NoteSummary[];
  folders?: { id: string; label: string }[];
  view: LibraryView;
  tag: string;
  sort: ResolvedSort;
  locale: string;
  backgroundUrls: Record<string, string>;
  activeNoteId?: string;
}) {
  const t = useMessages();
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [moving, setMoving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const selected = notes.filter(note => selection?.has(note.id));
  const count = format(t.folder.selectedCount, { count: selected.length });
  const source = selected[0]?.folderId ?? null;
  const sameFolder = selected.every(note => (note.folderId ?? null) === source);
  const labels = new Map(folders?.map(folder => [folder.id, folder.label]));

  function toggle(id: string) {
    setSelection(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function move(to: string | null) {
    const ids = selected.filter(note => (note.folderId ?? null) !== to).map(note => note.id);
    if (!ids.length || pending) return;
    setFailed(false);
    startTransition(async () => {
      try {
        const result = await moveNotes(ids, to);
        if (!result.ok) {
          setSelection(new Set(result.remaining));
          setFailed(true);
          setMoving(false);
          return;
        }
        setMoving(false);
        setSelection(null);
      } catch {
        setFailed(true);
        setMoving(false);
      }
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-1 px-1">
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {selection ? count : format(t.library.notes, { count: notes.length })}
        </span>
        {folders && (selection ? (
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="ghost" disabled={pending}
              onClick={() => { setSelection(null); setFailed(false); }}>{t.folder.cancel}</Button>
            <Button type="button" size="sm" disabled={!selected.length || pending}
              onClick={() => setMoving(true)}>{t.folder.moveNote}</Button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelection(new Set())}>
            {t.folder.selectNotes}
          </Button>
        ))}
      </div>
      {failed && <p role="alert" className="px-1 text-xs text-destructive">{t.folder.bulkMoveFailed}</p>}
      {notes.map(note => (
        <NoteListItem key={note.id} note={note} active={note.id === activeNoteId}
          backgroundUrls={backgroundUrls} t={t} locale={locale} href={noteHref(note.id, view, sort, tag)}
          folderLabel={view === "folder" ? undefined : (note.folderId && labels.has(note.folderId)
            ? `${t.library.root} / ${labels.get(note.folderId)}` : t.library.root)}
          selection={selection ? { checked: selection.has(note.id), disabled: pending, toggle: () => toggle(note.id) } : undefined}
        />
      ))}
      {folders && <MoveFolderDialog open={moving} onOpenChange={setMoving} onMove={move} folders={folders}
        pending={pending} currentFolder={sameFolder ? source : undefined} description={`${count} · ${t.folder.moveBody}`} />}
    </>
  );
}
