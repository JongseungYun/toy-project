"use client";

import { useEffect, useId, useState } from "react";
import { ArrowUpRightIcon, CaretDownIcon, FileTextIcon, LinkIcon, MarkdownLogoIcon } from "@phosphor-icons/react";
import { useMessages } from "@/components/i18n-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatLabel } from "@/lib/notes/display";
import { localDraftKey } from "@/lib/notes/local-draft";
import { noteHref } from "@/lib/notes/note-link";
import { listBacklinks } from "@/lib/notes/note-link-actions";
import type { Note } from "@/lib/notes/types";

export function NoteBacklinks({ note: { id, ownerId } }: { note: Pick<Note, "id" | "ownerId"> }) {
  const t = useMessages();
  const listId = useId();
  const [open, setOpen] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listBacklinks>>>();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let version = 0;
    function refresh() {
      clearTimeout(timer);
      const request = ++version;
      timer = setTimeout(async () => {
        const notes = await listBacklinks(id).catch(() => null);
        if (version === request) setRows(notes);
      }, 80);
    }
    // 다른 탭에서 저장을 마치고 초안을 지웠을 때도 최신 서버 내용을 확인한다.
    function onStorage(event: StorageEvent) {
      if (ownerId && event.newValue === null && event.key?.startsWith(localDraftKey(ownerId, ""))) refresh();
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      version++;
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [id, ownerId, attempt]);

  if (rows === null) {
    return (
      <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-t px-3 py-1 text-xs">
        {t.noteLinks.backlinksFailed}
        <Button variant="outline" size="sm" onClick={() => { setRows(undefined); setAttempt(n => n + 1); }}>
          {t.library.readRetry}
        </Button>
      </div>
    );
  }
  if (!rows?.length) return null;

  return (
    <nav aria-label={t.noteLinks.backlinks} data-testid="note-backlinks"
      className="flex max-h-[25%] min-h-0 shrink-0 flex-col border-t bg-background px-2 py-1">
      <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={listId}
        className="w-full justify-start" onClick={() => setOpen(value => !value)}>
        <LinkIcon data-icon="inline-start" />
        <span className="truncate">{t.noteLinks.backlinks}</span>
        <span className="text-muted-foreground">({rows.length})</span>
        <CaretDownIcon className={open ? "ml-auto" : "ml-auto -rotate-90"} />
      </Button>
      <ul id={listId} hidden={!open} className="max-h-32 overflow-y-auto overscroll-contain">
        {rows.map(row => {
          const Icon = row.format === "markdown" ? MarkdownLogoIcon : FileTextIcon;
          return (
            <li key={row.id}>
              <a data-backlink="" href={noteHref(row.id)} title={row.title}
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-full justify-start")}>
                <Icon data-icon="inline-start" />
                <span className="sr-only">{formatLabel(t, row.format)}</span>
                <span className="truncate">{row.title}</span>
                <span className="ml-auto max-w-2/5 truncate text-xs font-normal text-muted-foreground" title={row.folder}>{row.folder}</span>
                <ArrowUpRightIcon data-icon="inline-end" className="text-muted-foreground" />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
