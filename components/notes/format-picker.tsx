"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importPdf } from "@/lib/notes/pdf-client";
import { usePdfPassword } from "./use-pdf-password";
import {
  FilePdfIcon,
  FileTextIcon,
  MarkdownLogoIcon,
  PencilSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { createNote } from "@/lib/notes/actions";
import type { WritableFormat as NoteFormat } from "@/lib/notes/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useMessages } from "@/components/i18n-provider";
import { format as formatMessage, type Messages } from "@/lib/i18n/messages";

// 스펙이 정한 세 형식. 노트마다 하나를 고르고, 만든 뒤에는 바꾸지 않는다.
const CREATABLE_FORMATS: { format: NoteFormat; icon: typeof FileTextIcon }[] = [
  { format: "doc", icon: FileTextIcon },
  { format: "markdown", icon: MarkdownLogoIcon },
  { format: "canvas", icon: PencilSimpleIcon },
];

const DESCRIPTION = {
  doc: "docDesc",
  markdown: "markdownDesc",
  canvas: "canvasDesc",
} as const;

function FormatCards({
  onPick,
  pending,
  picked,
  t,
}: {
  onPick: (format: NoteFormat) => void;
  pending: boolean;
  /** 방금 고른 형식. 만들어지는 동안 그 카드에만 스피너를 둔다. */
  picked: NoteFormat | null;
  t: Messages;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {CREATABLE_FORMATS.map(({ format, icon: Icon }) => (
        <button
          key={format}
          type="button"
          disabled={pending}
          onClick={() => onPick(format)}
          className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 rounded-2xl border border-border bg-card p-3 text-left transition-colors hover:border-primary hover:bg-accent disabled:opacity-60 sm:flex sm:flex-col sm:gap-2 sm:p-4 sm:text-center"
        >
          <span className="row-span-2 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground sm:h-16 sm:w-full">
            {picked === format ? (
              <Spinner className="size-7" />
            ) : (
              <Icon className="size-7" />
            )}
          </span>
          <span className="text-sm font-semibold">{t.format[format]}</span>
          <span className="text-xs text-muted-foreground">
            {t.format[DESCRIPTION[format]]}
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * 새 노트 만들기. 좌측 패널 맨 위의 빈 카드와 빈 보관함 안내가 같은 창을 연다.
 * variant는 여는 자리만 다르게 하고 창의 내용은 하나로 둔다.
 */
export function FormatPicker({
  variant,
  folderId = null,
  recent = null,
}: {
  variant: "card" | "button";
  /** 지금 열려 있는 폴더. 새 노트는 이 안에 만들어진다. */
  folderId?: string | null;
  recent?: NoteFormat | null;
}) {
  const t = useMessages();
  const router = useRouter();
  const { requestPassword, dialog } = usePdfPassword();
  const fileInput = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<NoteFormat | null>(null);
  const [pending, startTransition] = useTransition();
  const shortcutTarget = useRef<HTMLButtonElement>(null);
  const creating = useRef(false);
  const quickLabel = recent ? formatMessage(t.format.quickCreate, { format: t.format[recent] }) : "";

  useEffect(() => {
    if (variant !== "card" || open) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || !event.altKey || !event.shiftKey ||
          event.ctrlKey || event.metaKey || event.code !== "KeyN") return;
      const target = event.target;
      if (target instanceof Element && target.closest("#note-body, input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=dialog], [role=alertdialog], [role=menu], [role=combobox]")) return;
      const button = shortcutTarget.current;
      if (!button || button.disabled || !button.getClientRects().length) return;
      event.preventDefault();
      button.click();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [variant, open]);

  function pick(format: NoteFormat, focusBody = false) {
    if (creating.current) return;
    creating.current = true;
    setPicked(format);
    startTransition(async () => {
      try {
        await createNote(format, folderId, focusBody);
      } finally {
        creating.current = false;
      }
    });
  }

  function upload(file: File) {
    if (creating.current) return;
    creating.current = true;
    setPicked(null);
    setProblem("");
    startTransition(async () => {
      try {
        const result = await importPdf(file, folderId, requestPassword);
        if (!result) return;
        if ("error" in result) return setProblem(t.pdf[result.error]);
        setOpen(false);
        router.push(`/notes/${result.id}`);
      } finally {
        creating.current = false;
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(value) => {
      if (!pending) {
        setOpen(value);
        setProblem("");
      }
    }}>
      {variant === "card" && recent && (
        <Button type="button" ref={shortcutTarget} disabled={pending} onClick={() => pick(recent, true)}
          className="mb-1.5 w-full" aria-keyshortcuts="Alt+Shift+N"
          title={`${quickLabel} (Alt+Shift+N)`}>
          {pending && !open ? <Spinner /> : <PlusIcon />}
          {quickLabel}
        </Button>
      )}
      <DialogTrigger
        render={
          variant === "card" ? (
            <button
              type="button"
              ref={!recent ? shortcutTarget : undefined}
              disabled={pending}
              aria-keyshortcuts={!recent ? "Alt+Shift+N" : undefined}
              className={`flex ${recent ? "h-9" : "h-20 flex-col"} w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-sidebar-border bg-sidebar text-xs text-muted-foreground transition-colors hover:border-primary hover:bg-sidebar-accent hover:text-primary`}
            >
              <PlusIcon className="size-5" />
              {t.library.newNote}
            </button>
          ) : (
            <Button>{t.library.newNote}</Button>
          )
        }
      />
      <DialogContent className="max-h-[90dvh] overflow-y-auto data-[nested-dialog-open]:invisible sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t.format.pickerTitle}</DialogTitle>
          <DialogDescription>
            {t.format.pickerLead}
          </DialogDescription>
        </DialogHeader>
        {/* 만드는 중일 때만 스피너를 둔다. 끝나거나 취소한 뒤에는 남기지 않는다. */}
        <FormatCards
          onPick={pick}
          pending={pending}
          picked={pending ? picked : null}
          t={t}
        />
        <div className="grid gap-1.5 text-center text-xs text-muted-foreground">
          <input type="file" ref={fileInput} hidden accept="application/pdf,.pdf" aria-label={t.pdf.importFile}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) upload(file);
            }} />
          <Button variant="outline" type="button" disabled={pending} onClick={() => fileInput.current?.click()}>
            {pending && !picked ? <><Spinner />{t.pdf.opening}</> : <><FilePdfIcon />{t.pdf.importFile}</>}
          </Button>
          {problem ? <p role="alert" className="text-destructive">{problem}</p> : t.pdf.hint}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            {t.format.cancel}
          </Button>
        </DialogFooter>
        {dialog}
      </DialogContent>
    </Dialog>
  );
}
