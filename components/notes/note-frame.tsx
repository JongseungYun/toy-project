"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeftIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { linkedNoteId, noteHref } from "@/lib/notes/note-link";
import { canOpenNoteLink } from "@/lib/notes/note-link-actions";
import { formatUpdatedAt, untitledTitle } from "@/lib/notes/display";
import type { NoteFormat } from "@/lib/notes/types";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type {
  RemoteNote,
  SaveStatus,
} from "@/components/notes/use-note-autosave";
import { useLocale, useMessages } from "@/components/i18n-provider";
import { format, type Messages } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/locales";
import { cn } from "@/lib/utils";
import { searchHref } from "@/lib/notes/search";
import { libraryHref, resolveLibraryView } from "@/lib/notes/library-view";
import { resolveSort } from "@/lib/notes/sort";
import { NoteRevisionButton } from "@/components/notes/note-revision-button";
import { useNoteFind } from "@/components/notes/note-find";
import type { RestoreRevisionResult } from "@/lib/notes/revisions";

function SaveIndicator({
  t,
  locale,
  status,
  draftProtected,
  savedAt,
  savedCount,
  onRetry,
}: {
  t: Messages;
  locale: Locale;
  status: SaveStatus;
  draftProtected: boolean;
  savedAt: string;
  savedCount: number;
  onRetry: () => void;
}) {
  if (status === "pending") {
    return (
      <span
        data-testid="save-state"
        data-state="pending"
        data-saved-count={savedCount}
        className="flex items-center gap-1.5 text-xs text-muted-foreground"
        role="status"
      >
        <span className="size-1.5 rounded-full bg-muted-foreground" />
        {t.note.pending}
      </span>
    );
  }

  if (status === "saving") {
    return (
      <span
        data-testid="save-state"
        data-state="saving"
        data-saved-count={savedCount}
        className="flex items-center gap-1.5 text-xs text-muted-foreground"
      >
        <Spinner className="size-3.5" />
        {t.note.saving}
      </span>
    );
  }

  if (status === "error" || status === "offline" || status === "conflict") {
    const label =
      status === "conflict"
        ? t.note.conflictWaiting
        : status === "offline"
          ? t.note.offline
          : t.note.saveFailed;
    return (
      <div
        data-testid="save-state"
        data-state={status}
        data-saved-count={savedCount}
        role="status"
        className="flex min-w-0 flex-col items-start gap-0.5 text-left text-xs @lg/note:items-end @lg/note:text-right"
      >
        {status === "conflict" ? (
          <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
            <WarningIcon className="size-3.5 shrink-0" />
            {label}
          </span>
        ) : (
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-1.5 font-medium text-destructive"
          >
            <WarningIcon className="size-3.5 shrink-0" />
            {label}
          </button>
        )}
        <span className="text-muted-foreground">
          {draftProtected ? t.note.localDraftSaved : t.note.localDraftUnsaved}
        </span>
      </div>
    );
  }

  if (status === "unprotected") {
    return (
      <button
        type="button"
        data-testid="save-state"
        data-state={status}
        data-saved-count={savedCount}
        onClick={onRetry}
        className="flex items-center gap-1.5 text-xs font-medium text-destructive"
      >
        <WarningIcon className="size-3.5" />
        {t.note.draftUnavailable}
      </button>
    );
  }

  return (
    <span
      data-testid="save-state"
      data-state="saved"
      data-saved-count={savedCount}
      className="flex items-center gap-1.5 text-xs text-muted-foreground"
    >
      <span className="size-1.5 rounded-full bg-emerald-500" />
      {format(t.note.saved, {
        time: formatUpdatedAt(savedAt, { locale, yesterday: t.note.yesterday }),
      })}
    </span>
  );
}

/**
 * 형식과 무관하게 같은 노트 머리말과 충돌 알림. 세 형식이 같은 자리에서
 * 제목을 고치고 같은 방식으로 저장 상태를 본다. 형식마다 다른 도구는
 * actions로 머리말 오른쪽에 붙는다.
 */
export function NoteFrame({
  noteId,
  onRestoreRevision,
  format,
  title,
  onTitleChange,
  status,
  draftProtected,
  savedAt,
  savedCount,
  onRetry,
  remote,
  onTakeRemote,
  onKeepMine,
  actions,
  children,
}: {
  noteId: string;
  onRestoreRevision: (revisionId: string) => Promise<RestoreRevisionResult["status"]>;
  format: NoteFormat;
  title: string;
  onTitleChange: (value: string) => void;
  status: SaveStatus;
  draftProtected: boolean;
  savedAt: string;
  savedCount: number;
  onRetry: () => void;
  remote: RemoteNote | null;
  onTakeRemote: () => void;
  onKeepMine: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const t = useMessages();
  const locale = useLocale();
  const params = useSearchParams();
  const query = params.get("q");
  const { button: findButton, bar: findBar, content: findContent } = useNoteFind(query, format !== "pdf");
  const router = useRouter();
  const [destination, setDestination] = useState<string | null>(null);
  const [linkError, setLinkError] = useState("");
  const needsAttention =
    status === "error" ||
    status === "offline" ||
    status === "conflict" ||
    status === "unprotected";

  // 저장 실패를 해결한 뒤 사용자의 요청 없이 뒤늦게 이동하지 않는다.
  if (destination && needsAttention) setDestination(null);
  useEffect(() => {
    if (!destination || status !== "saved") return;
    let active = true;
    canOpenNoteLink(destination).catch(() => null).then(allowed => {
      if (!active) return;
      setDestination(null);
      if (allowed) router.push(destination);
      else setLinkError(allowed === null ? t.library.readErrorTitle : t.noteLinks.unavailable);
    });
    return () => { active = false; };
  }, [destination, router, status, t]);

  function followLink(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const anchor = event.target.closest("#note-body a[href], #note-viewer a[href], a[data-backlink]");
    const id = linkedNoteId(anchor?.getAttribute("href"));
    if (!id || event.altKey) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      if (anchor?.closest("[contenteditable]")) {
        event.preventDefault();
        window.open(noteHref(id), "_blank", "noopener");
      }
      return;
    }
    event.preventDefault();
    if (id === noteId || (!anchor?.hasAttribute("data-backlink") && !window.getSelection()?.isCollapsed)) return;
    setLinkError("");
    if (status === "conflict" || status === "offline") return;
    if (status !== "saved" && status !== "saving") onRetry();
    setDestination(noteHref(id));
  }
  const compose = params.get("compose") === "1";
  useEffect(() => {
    if (!compose) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("note-body")?.focus({ preventScroll: true });
      const url = new URL(window.location.href);
      url.searchParams.delete("compose");
      window.history.replaceState(null, "", url);
    });
    return () => cancelAnimationFrame(frame);
  }, [compose, noteId]);
  const view = resolveLibraryView(params.get("view") ?? undefined);
  const backHref = query
    ? searchHref(query)
    : view === "folder"
      ? "/"
      : libraryHref(
          view,
          resolveSort({
            sort: params.get("sort") ?? undefined,
            dir: params.get("dir") ?? undefined,
          }),
          null,
          params.get("tag") ?? "",
        );

  return (
    <>
      <div
        data-testid="note-header"
        className={cn(
          "grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 border-b border-border px-3 py-2",
          !needsAttention && "@lg/note:flex",
        )}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          className="sm:hidden"
          render={<Link href={backHref} aria-label={t.library.backToList} />}
          nativeButton={false}
        >
          <ArrowLeftIcon />
        </Button>
        <input
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          aria-label={t.note.titleLabel}
          placeholder={untitledTitle(t, format)}
          className="col-start-2 min-w-0 w-full flex-1 rounded-sm border border-transparent bg-transparent px-1.5 py-1 text-base font-semibold outline-none focus:border-border sm:col-span-2 sm:col-start-1 @lg/note:text-[15px]"
        />
        <div
          className={cn(
            "col-span-2 flex min-w-0 flex-wrap items-center gap-2",
            !needsAttention && "@lg/note:contents",
          )}
        >
          <div
            className={cn(
              "min-w-24 flex-1 @lg/note:min-w-0 @lg/note:flex-none",
              needsAttention && "basis-full",
            )}
          >
            <SaveIndicator
              t={t}
              locale={locale}
              status={status}
              draftProtected={draftProtected}
              savedAt={savedAt}
              savedCount={savedCount}
              onRetry={onRetry}
            />
          </div>
          <div
            className="ml-auto flex min-w-0 max-w-full shrink-0 flex-wrap items-center justify-end gap-1"
            data-testid="note-actions"
          >
            {destination && <Spinner aria-label={t.library.readRetrying} />}
            {findButton}
            <NoteRevisionButton noteId={noteId} format={format} canRestore={status === "saved"} restore={onRestoreRevision} />
            {actions}
          </div>
        </div>
      </div>

      {remote && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 border-b border-border bg-muted px-3 py-2 text-sm"
        >
          <span className="min-w-45 flex-1">{t.note.conflict}</span>
          <Button size="sm" variant="outline" onClick={onTakeRemote}>
            {t.note.takeRemote}
          </Button>
          <Button size="sm" onClick={onKeepMine}>
            {t.note.keepMine}
          </Button>
        </div>
      )}

      {linkError && (
        <div role="alert" className="flex items-center justify-between gap-2 border-b bg-muted px-3 py-1 text-sm">
          {linkError}
          <Button size="icon-sm" variant="ghost" aria-label={t.revisions.close} onClick={() => setLinkError("")}><XIcon /></Button>
        </div>
      )}
      {findBar}
      <div className="contents" ref={findContent} onClick={followLink}>
        {children}
      </div>
    </>
  );
}
