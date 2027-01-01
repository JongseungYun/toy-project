"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LockKeyIcon } from "@phosphor-icons/react";
import { useMessages } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PdfPasswordRequest } from "@/lib/notes/pdf-client";

export function usePdfPassword() {
  const t = useMessages();
  const [prompt, setPrompt] = useState<{ incorrect: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<Parameters<PdfPasswordRequest>[1] | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.(null);
      pending.current = null;
    };
  }, []);

  const requestPassword = useCallback<PdfPasswordRequest>((incorrect, reply) => {
    if (!mounted.current) return reply(null);
    pending.current = reply;
    setPrompt({ incorrect });
  }, []);

  function answer(value: string | null) {
    if (input.current) input.current.value = "";
    const reply = pending.current;
    pending.current = null;
    setPrompt(null);
    reply?.(value);
  }

  const dialog = prompt && (
    <Dialog open onOpenChange={open => { if (!open) answer(null); }}>
      <DialogContent initialFocus={input} className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <LockKeyIcon className="size-5" />{t.pdf.password}
          </DialogTitle>
          <DialogDescription>{t.pdf.passwordHint}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" autoComplete="off" onSubmit={event => {
          event.preventDefault();
          if (input.current?.value) answer(input.current.value);
        }}>
          <div className="grid gap-2">
            <Input ref={input} required type="password" autoComplete="off" aria-label={t.pdf.password}
              aria-invalid={prompt.incorrect} placeholder={t.pdf.password} />
            {prompt.incorrect && <p role="alert" className="text-sm text-destructive">{t.pdf.incorrectPassword}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => answer(null)}>{t.format.cancel}</Button>
            <Button type="submit">{t.pdf.open}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
  return { requestPassword, dialog };
}
