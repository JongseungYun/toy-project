"use client";

import { useState, useTransition } from "react";
import { PlusIcon, TagIcon, XIcon } from "@phosphor-icons/react";
import { useMessages } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { format } from "@/lib/i18n/messages";
import { setNoteTag } from "@/lib/notes/tag-actions";
import { hasTag, normalizeTag, TAG_LENGTH } from "@/lib/notes/tags";

export function NoteTags({ noteId, tags, available }: {
  noteId: string;
  tags: string[];
  available: string[] | null;
}) {
  const t = useMessages().tags;
  const [value, setValue] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const label = normalizeTag(value);
  const duplicate = hasTag(tags, label);
  const suggestions = available?.filter(tag =>
    !hasTag(tags, tag) && tag.toLowerCase().includes(label.toLowerCase()),
  );

  function change(tag: string, attached: boolean) {
    if (pending || !tag || (attached && hasTag(tags, tag))) return;
    setFailed(false);
    startTransition(async () => {
      try {
        const saved = await setNoteTag(noteId, tag, attached);
        if (!saved) setFailed(true);
        else if (attached) setValue("");
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <Popover onOpenChange={open => { if (!open) { setValue(""); setFailed(false); } }}>
      <PopoverTrigger render={
        <Button variant="outline" size="icon-sm" aria-label={t.edit}
          title={tags.length ? tags.map(tag => "#" + tag).join(" ") : t.edit}>
          {pending ? <Spinner /> : <TagIcon weight={tags.length ? "fill" : "regular"} />}
        </Button>
      } />
      <PopoverContent className="max-h-[min(26rem,var(--available-height))] max-w-[calc(100vw-2rem)] gap-3 overflow-y-auto">
        <PopoverTitle>{t.edit}</PopoverTitle>
        <form onSubmit={event => {
          event.preventDefault();
          change(suggestions?.find(tag => tag.toLowerCase() === label.toLowerCase()) ?? label, true);
        }}>
          <FieldGroup>
            <Field>
              <InputGroup>
                <InputGroupInput aria-label={t.name} placeholder={t.name} autoComplete="off"
                  maxLength={TAG_LENGTH} value={value} readOnly={pending}
                  onKeyDown={event => {
                    if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229))
                      event.preventDefault();
                  }}
                  onChange={event => { setFailed(false); setValue(event.target.value); }} />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton type="submit" variant="default" disabled={!label || duplicate || pending}>
                    {t.add}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>
          </FieldGroup>
        </form>
        {duplicate && <p role="status" className="text-xs text-muted-foreground">{t.duplicate}</p>}
        {failed && <p role="alert" className="text-xs text-destructive">{t.failed}</p>}
        {!!tags.length && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map(tag => (
              <Button key={tag} variant="secondary" size="sm" disabled={pending}
                className="max-w-full" aria-label={format(t.remove, { tag })}
                onClick={() => change(tag, false)}>
                <span className="truncate">#{tag}</span><XIcon data-icon="inline-end" />
              </Button>
            ))}
          </div>
        )}
        {suggestions === undefined ? <p role="alert">{t.loadFailed}</p> : suggestions.length > 0 && (
          <>
            <p className="text-xs text-muted-foreground">{t.suggestions}</p>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map(tag => (
                <Button key={tag} variant="outline" size="sm" disabled={pending}
                  className="max-w-full" onClick={() => change(tag, true)}>
                  <PlusIcon data-icon="inline-start" /><span className="truncate">{tag}</span>
                </Button>
              ))}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
