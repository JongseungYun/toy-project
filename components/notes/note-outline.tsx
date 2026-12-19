"use client";

import { useRef, useState, type RefObject } from "react";
import { ListDashesIcon } from "@phosphor-icons/react";
import { useMessages } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { markdownOutline } from "@/lib/notes/markdown-outline";
import { HEADING_SELECTOR, headingLabel, revealSection } from "@/lib/notes/note-sections";

type Entry = { text: string; depth: number; jump: () => void };
type Props = { editor: RefObject<HTMLDivElement | null> }
  | { source: RefObject<HTMLTextAreaElement | null>; viewer: RefObject<HTMLDivElement | null> };

function readEntries(props: Props): Entry[] {
  const root = "editor" in props ? props.editor.current : props.viewer.current;
  if (root) {
    return Array.from(root.querySelectorAll<HTMLElement>(HEADING_SELECTOR), heading => ({
      text: headingLabel(heading),
      depth: Number(heading.tagName.slice(1)),
      jump() {
        if (!root.contains(heading)) return;
        revealSection(heading);
        root.focus({ preventScroll: true });
        if (root.isContentEditable) window.getSelection()?.collapse(heading, 0);
        heading.scrollIntoView({ block: "start", inline: "nearest" });
      },
    })).filter(entry => entry.text);
  }
  const input = "source" in props ? props.source.current : null;
  if (!input) return [];
  return markdownOutline(input.value).map(({ text, depth, offset }) => ({
    text, depth,
    jump() {
      input.setSelectionRange(offset, offset);
      input.focus();
    },
  }));
}

export function NoteOutline(props: Props) {
  const t = useMessages().outline;
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const jumped = useRef(false);
  return (
    <Popover open={entries !== null} onOpenChange={open => {
      if (open) jumped.current = false;
      setEntries(open ? readEntries(props) : null);
    }}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="icon-sm" aria-label={t.title} title={t.title} />}>
        <ListDashesIcon />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-w-[90vw]" finalFocus={() => !jumped.current}>
        <PopoverTitle>{t.title}</PopoverTitle>
        {entries?.length ? (
          <ol className="max-h-[50dvh] overflow-y-auto">
            {entries.map((entry, index) => (
              <li key={index} style={{ paddingInlineStart: (entry.depth - 1) * 10 }}>
                <Button type="button" variant="ghost" size="sm" className="h-auto w-full justify-start whitespace-normal text-start [overflow-wrap:anywhere]"
                  onClick={() => { jumped.current = true; setEntries(null); entry.jump(); }}>
                  {entry.text}
                </Button>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-muted-foreground">{t.empty}</p>}
      </PopoverContent>
    </Popover>
  );
}
