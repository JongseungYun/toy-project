"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { useMessages } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatLabel } from "@/lib/notes/display";
import { noteHref } from "@/lib/notes/note-link";
import { listLinkTargets } from "@/lib/notes/note-link-actions";
import { normalizeSearchText } from "@/lib/notes/search";

type PickNote = (href: string, title: string) => void;

function NotePicker({ pick }: { pick: PickNote }) {
  const t = useMessages();
  const inputId = useId();
  const { id } = useParams<{ id: string }>();
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [targets, setTargets] = useState<Awaited<ReturnType<typeof listLinkTargets>>>();

  useEffect(() => {
    let active = true;
    listLinkTargets(id).catch(() => null).then(notes => {
      if (active) setTargets(notes);
    });
    return () => { active = false; };
  }, [id, attempt]);

  const phrase = normalizeSearchText(query).toLowerCase();
  const matches = targets?.filter(note =>
    [note.title, note.folder].some(text => normalizeSearchText(text).toLowerCase().includes(phrase)),
  );
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <Field>
        <FieldLabel htmlFor={inputId}>{t.noteLinks.find}</FieldLabel>
        <Input id={inputId} autoFocus type="search" value={query} onChange={e => setQuery(e.target.value)} />
      </Field>
      {targets === undefined ? (
        <span role="status" className="flex items-center gap-2 text-muted-foreground"><Spinner />{t.library.readRetrying}</span>
      ) : targets === null ? (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          {t.library.readErrorTitle}
          <Button size="sm" variant="outline" onClick={() => { setTargets(undefined); setAttempt(n => n + 1); }}>
            {t.library.readRetry}
          </Button>
        </div>
      ) : !matches?.length ? (
        <p role="status" className="text-muted-foreground">{targets.length ? t.noteLinks.noMatch : t.noteLinks.empty}</p>
      ) : (
        <ul className="max-h-52 overflow-y-auto overscroll-contain">
          {matches.map(note => (
            <li key={note.id}>
              <Button type="button" variant="ghost" className="h-auto w-full justify-start rounded-md px-2 py-2 text-left"
                onClick={() => pick(noteHref(note.id), note.title)}>
                <span className="grid min-w-0 gap-0.5">
                  <span className="truncate" title={note.title}>{note.title}</span>
                  <span className="truncate text-xs font-normal text-muted-foreground" title={note.folder}>
                    {formatLabel(t, note.format)} · {note.folder}
                  </span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LinkDestination({ pick, internal = false, children }: {
  pick: PickNote;
  internal?: boolean;
  children: ReactNode;
}) {
  const t = useMessages();
  const [notes, setNotes] = useState(internal);
  return (
    <>
      <ToggleGroup aria-label={t.formatBar.link} variant="outline" size="sm" spacing={0}
        className="w-full shrink-0" value={[notes ? "notes" : "web"]}
        onValueChange={values => { if (values.length) setNotes(values[0] === "notes"); }}>
        <ToggleGroupItem value="web" className="flex-1">{t.noteLinks.web}</ToggleGroupItem>
        <ToggleGroupItem value="notes" className="flex-1">{t.library.root}</ToggleGroupItem>
      </ToggleGroup>
      {notes ? <NotePicker pick={pick} /> : children}
    </>
  );
}
