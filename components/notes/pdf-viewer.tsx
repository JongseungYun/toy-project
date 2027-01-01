"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  CaretLeftIcon, CaretRightIcon, DownloadSimpleIcon, ArrowsOutLineHorizontalIcon,
  MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon,
} from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import { openPdf, takeImportedPdf, type PdfDocument } from "@/lib/notes/pdf-client";
import { PDF_BUCKET } from "@/lib/notes/pdf";
import type { Note, PdfContent } from "@/lib/notes/types";
import { useMessages } from "@/components/i18n-provider";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NoteFrame } from "./note-frame";
import { NoteBacklinks } from "./note-backlinks";
import { useNoteAutosave } from "./use-note-autosave";
import { usePdfPassword } from "./use-pdf-password";

function PdfPages({ doc }: { doc: PdfDocument }) {
  const t = useMessages().pdf;
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [width, setWidth] = useState(0);
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = scroller.current!;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [page]);

  useEffect(() => {
    if (!width) return;
    const target = canvas.current!;
    let cancelled = false;
    let task: ReturnType<Awaited<ReturnType<PdfDocument["getPage"]>>["render"]> | undefined;
    async function paint() {
      const pdfPage = await doc.getPage(page);
      if (cancelled) return;
      const original = pdfPage.getViewport({ scale: 1 });
      const cssWidth = width * zoom / 100;
      const cssHeight = cssWidth * original.height / original.width;
      const density = Math.min(window.devicePixelRatio, Math.sqrt(16_000_000 / (cssWidth * cssHeight)));
      const viewport = pdfPage.getViewport({ scale: density * cssWidth / original.width });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      target.style.width = cssWidth + "px";
      target.style.height = cssHeight + "px";
      task = pdfPage.render({ canvas: target, viewport });
      await task.promise;
      if (!cancelled) setFailedPage(null);
    }
    paint().catch(() => { if (!cancelled) setFailedPage(page); });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, width, zoom]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b px-2 py-1.5 text-sm tabular-nums">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={t.previous} title={t.previous}
            disabled={page === 1} onClick={() => setPage(page - 1)}><CaretLeftIcon /></Button>
          <Input key={page} aria-label={t.page} inputMode="numeric" className="h-8 w-14 px-1 text-center"
            defaultValue={page} onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }} onBlur={(event) => {
              const value = Number(event.target.value);
              const next = Number.isInteger(value) && value > 0 ? Math.min(doc.numPages, value) : page;
              event.target.value = String(next);
              setPage(next);
            }} />
          <span className="text-muted-foreground">/ {doc.numPages}</span>
          <Button variant="ghost" size="icon-sm" aria-label={t.next} title={t.next}
            disabled={page === doc.numPages} onClick={() => setPage(page + 1)}><CaretRightIcon /></Button>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={t.zoomOut} title={t.zoomOut}
            disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}><MagnifyingGlassMinusIcon /></Button>
          <span className="w-11 text-center">{zoom}%</span>
          <Button variant="ghost" size="icon-sm" aria-label={t.zoomIn} title={t.zoomIn}
            disabled={zoom >= 300} onClick={() => setZoom(zoom + 25)}><MagnifyingGlassPlusIcon /></Button>
          <Button variant="outline" size="sm" title={t.fit} onClick={() => setZoom(100)}>
            <ArrowsOutLineHorizontalIcon />{t.fit}
          </Button>
        </div>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-muted/50 p-3 sm:p-5">
        {failedPage === page && <p role="alert" className="text-center text-sm text-destructive">{t.loadFailed}</p>}
        <canvas ref={canvas} key={page} data-testid="pdf-page" aria-label={`${t.page} ${page}`}
          className="mx-auto block max-w-none bg-white shadow-sm" />
      </div>
    </>
  );
}

export function PdfViewer({ note, actions }: { note: Note; actions?: ReactNode }) {
  const t = useMessages();
  const { path, fileName } = note.content as PdfContent;
  const readDraft = useCallback(() => ({ content: note.content, preview: note.preview }), [note.content, note.preview]);
  const applyRemote = useCallback(() => {}, []); // PDF 원본은 바뀌지 않고 제목만 복원한다.
  const autosave = useNoteAutosave({ note, readDraft, applyRemote });
  const [loaded, setLoaded] = useState<{ doc: PdfDocument; url: string } | null>(null);
  const { requestPassword, dialog } = usePdfPassword();
  const [problem, setProblem] = useState<"locked" | "loadFailed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let doc: PdfDocument | undefined;
    let url: string | undefined;
    async function load() {
      // 실제로 유지되는 뷰어만 가져오기에서 넘긴 문서를 받는다.
      await Promise.resolve();
      if (cancelled) return;
      const imported = takeImportedPdf(path);
      let file: Blob;
      if (imported) {
        file = imported.file;
        doc = imported.doc;
      } else {
        const { data, error } = await createClient().storage.from(PDF_BUCKET).download(path);
        if (cancelled) return;
        if (error) throw error;
        file = data;
        const opened = await openPdf(file, requestPassword);
        if (!opened) {
          if (!cancelled) setProblem("locked");
          return;
        }
        doc = opened;
      }
      if (cancelled) return doc.loadingTask.destroy();
      url = URL.createObjectURL(file);
      setLoaded({ doc, url });
    }
    load().catch(() => { if (!cancelled) setProblem("loadFailed"); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      void doc?.loadingTask.destroy();
    };
  }, [path, attempt, requestPassword]);

  return (
    <NoteFrame
      noteId={note.id} format="pdf" onRestoreRevision={autosave.restoreFromHistory}
      title={autosave.title} onTitleChange={autosave.setTitle} status={autosave.status}
      draftProtected={autosave.draftProtected} savedAt={autosave.savedAt} savedCount={autosave.savedCount}
      onRetry={() => void autosave.saveNow()} remote={autosave.remote}
      onTakeRemote={autosave.takeRemote} onKeepMine={autosave.keepMine}
      actions={<>
        <Button variant="outline" size="icon-sm" aria-label={t.pdf.download} title={t.pdf.download}
          disabled={!loaded} onClick={() => {
            if (!loaded) return;
            const link = document.createElement("a");
            link.href = loaded.url;
            link.download = fileName;
            link.click();
          }}><DownloadSimpleIcon /></Button>
        {actions}
      </>}
    >
      {loaded ? <PdfPages doc={loaded.doc} /> : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground">
          {problem ? <>
            <span role="status">{t.pdf[problem]}</span>
            <Button variant="outline" onClick={() => { setProblem(null); setAttempt(attempt + 1); }}>
              {problem === "locked" ? t.pdf.open : t.library.readRetry}
            </Button>
          </> : <><Spinner />{t.pdf.opening}</>}
        </div>
      )}
      <NoteBacklinks note={note} />
      {dialog}
    </NoteFrame>
  );
}
