"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckIcon, TagIcon } from "@phosphor-icons/react";
import { useMessages } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { libraryHref } from "@/lib/notes/library-view";
import type { ResolvedSort } from "@/lib/notes/sort";

export function TagFilter({ tags, tag, sort }: {
  tags: string[] | null;
  tag: string;
  sort: ResolvedSort;
}) {
  const t = useMessages().tags;
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={
        <Button variant={tag ? "default" : "outline"} size="icon-sm" aria-label={t.filter} title={t.filter}>
          <TagIcon weight={tag ? "fill" : "regular"} />
        </Button>
      } />
      <PopoverContent align="end" className="max-h-[min(24rem,var(--available-height))] max-w-[calc(100vw-2rem)] gap-2 overflow-y-auto">
        <PopoverTitle>{t.filter}</PopoverTitle>
        {tags === null ? <p role="alert">{t.loadFailed}</p> : !tags.length ? (
          <p className="text-sm text-muted-foreground">{t.hint}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {tags.map(label => {
              const current = label.toLowerCase() === tag.toLowerCase();
              return (
                <Button key={label} variant={current ? "secondary" : "outline"} size="sm"
                  className="max-w-full" nativeButton={false} onClick={() => setOpen(false)}
                  render={<Link href={libraryHref("all", sort, null, label)} aria-current={current ? "page" : undefined} />}>
                  {current && <CheckIcon data-icon="inline-start" />}
                  <span className="truncate">#{label}</span>
                </Button>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
