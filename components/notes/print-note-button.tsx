"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { PrinterIcon } from "@phosphor-icons/react";
import { useMessages } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { displayTitle } from "@/lib/notes/display";
import type { NoteContent, NoteFormat } from "@/lib/notes/types";
import { NoteReader } from "./note-reader";

type Draft = { content: NoteContent; preview: string };
type Props = { title: string; format: NoteFormat; read: () => Draft };

function PrintButton({ onClick }: { onClick: () => void }) {
  const t = useMessages();
  return (
    <Button type="button" variant="outline" size="icon-sm" onClick={onClick}
      aria-label={t.export.print} title={t.export.print}>
      <PrinterIcon />
    </Button>
  );
}

export function SharedNotePrintButton() {
  return <PrintButton onClick={() => window.print()} />;
}

export function PrintNoteButton(props: Props) {
  const t = useMessages();
  const [sheet, setSheet] = useState<{ title: string; content: NoteContent } | null>(null);
  const article = useRef<HTMLElement>(null);
  const preparing = useRef(false);

  function prepare() {
    if (article.current) return;
    const draft = props.read();
    const title = displayTitle({ title: props.title, format: props.format, preview: draft.preview }, t);
    flushSync(() => setSheet({ title, content: draft.content }));
  }

  const beforePrint = useEffectEvent(prepare);
  useEffect(() => {
    const before = () => beforePrint();
    const after = () => setSheet(null);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);

  async function print() {
    if (preparing.current) return;
    preparing.current = true;
    try {
      prepare();
      const page = article.current;
      if (!page) return;
      // 숨겨진 뷰어의 이미지도 인쇄를 시작하기 전에 읽는다.
      await Promise.allSettled(Array.from(page.querySelectorAll("img"), image => image.decode()));
      await document.fonts.ready;
      if (page.isConnected) window.print();
    } finally {
      preparing.current = false;
    }
  }

  return (
    <>
      <PrintButton onClick={print} />
      {sheet && createPortal(
        <article ref={article} className="note-print">
          <h1>{sheet.title}</h1>
          <div className={props.format === "doc" ? "prose-note" : undefined}>
            <NoteReader content={sheet.content} format={props.format} />
          </div>
        </article>, document.body,
      )}
    </>
  );
}
