"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { CaretDownIcon, CaretUpIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useMessages } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { findNoteRanges, revealNoteRange, textRanges } from "@/lib/notes/find-in-note";
import { markdownSourceMatches } from "@/lib/notes/markdown-search";
import { revealSection } from "@/lib/notes/note-sections";
import { matchRanges, REVISIT_SEARCH_RESULT } from "@/lib/notes/search";

function searchTarget(container: HTMLDivElement) {
  return container.querySelector("#note-viewer") ?? container.querySelector("#note-body");
}

// textarea 내부에는 Range를 만들 수 없어 같은 줄바꿈과 스크롤을 쓰는 표시용 레이어를 둔다.
function sourceLayer(source: HTMLTextAreaElement) {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.className = "pointer-events-none absolute bottom-0 left-0 overflow-hidden text-transparent";
  const style = getComputedStyle(source);
  layer.style.fontFamily = style.fontFamily;
  layer.style.fontSize = style.fontSize;
  layer.style.lineHeight = style.lineHeight;
  layer.style.padding = style.padding;
  layer.style.whiteSpace = style.whiteSpace;
  layer.style.overflowWrap = style.overflowWrap;
  layer.style.letterSpacing = style.letterSpacing;
  source.after(layer);
  function syncScroll() {
    layer.scrollTop = source.scrollTop;
    layer.scrollLeft = source.scrollLeft;
  }
  function syncSize() {
    layer.style.width = `${source.clientWidth}px`;
    layer.style.height = `${source.clientHeight}px`;
    syncScroll();
  }
  const observer = new ResizeObserver(syncSize);
  observer.observe(source);
  source.addEventListener("scroll", syncScroll);
  syncSize();
  return {
    source,
    layer,
    syncScroll,
    syncSize,
    remove() {
      observer.disconnect();
      source.removeEventListener("scroll", syncScroll);
      layer.remove();
    },
  };
}

function reveal(range: Range, container: HTMLDivElement | null, mirror: ReturnType<typeof sourceLayer> | null) {
  if (!container) return;
  revealSection(range.startContainer);
  if (range.endContainer !== range.startContainer) revealSection(range.endContainer);
  mirror?.syncSize();
  revealNoteRange(range, container);
  if (mirror) mirror.source.scrollTop = mirror.layer.scrollTop;
}

function FindBar({ content, input, initialQuery, close }: {
  content: RefObject<HTMLDivElement | null>;
  input: RefObject<HTMLInputElement | null>;
  initialQuery: string;
  close: () => void;
}) {
  const t = useMessages().find;
  const [query, setQuery] = useState(initialQuery);
  const bar = useRef<HTMLDivElement>(null);
  const [results, setMatches] = useState<Range[] | null>(null);
  const matches = results ?? [];
  const pending = !!initialQuery && results === null;
  const firstSearch = useRef(true);
  const [index, setIndex] = useState(0);
  const mirror = useRef<ReturnType<typeof sourceLayer> | null>(null);
  const active = matches[index];

  // 검색 결과에서 들어올 때는 입력 키보드를 띄우지 않고 Enter와 Esc만 바로 받는다.
  useLayoutEffect(() => {
    if (initialQuery && !pending) bar.current?.focus({ preventScroll: true });
  }, [initialQuery, pending]);

  useEffect(() => {
    const container = content.current!;
    let target: Element | null = null;
    let frame = 0;
    function refresh() {
      target = searchTarget(container);
      if (mirror.current && mirror.current.source !== target) {
        mirror.current.remove();
        mirror.current = null;
      }
      let next: Range[] = [];
      if (target instanceof HTMLTextAreaElement && query.trim()) {
        mirror.current ??= sourceLayer(target);
        const root = mirror.current.layer;
        root.textContent = target.value;
        mirror.current.syncScroll();
        if (root.firstChild instanceof Text) {
          const offsets = query === initialQuery
            ? markdownSourceMatches(target.value, query)
            : matchRanges(target.value, query);
          next = textRanges(root.firstChild, offsets);
        }
      } else if (target) {
        next = findNoteRanges(target, query);
      }
      // 제목만 일치하거나 저장본과 다른 초안을 열었다면 찾기 창을 띄우지 않는다.
      if (firstSearch.current && initialQuery && !next.length) return close();
      firstSearch.current = false;
      setMatches(next);
      setIndex(0);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    }
    // 편집·이력 복원·Markdown 뷰어 전환으로 검색 대상이 교체될 수 있다.
    const observer = new MutationObserver(records => {
      if (!target?.isConnected || records.some(record => target?.contains(record.target))) schedule();
    });
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    container.addEventListener("input", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      container.removeEventListener("input", schedule);
      mirror.current?.remove();
      mirror.current = null;
    };
  }, [content, query, initialQuery, close]);

  useLayoutEffect(() => {
    if (!results?.length || !CSS.highlights) return;
    const all = new Highlight();
    for (const range of results) all.add(range);
    CSS.highlights.set("note-match", all);
    return () => { CSS.highlights.delete("note-match"); };
  }, [results]);

  useLayoutEffect(() => {
    if (!active) return;
    if (CSS.highlights) CSS.highlights.set("note-current", new Highlight(active));
    // 본문을 고치는 동안에는 검색 결과를 갱신하되 편집 중인 위치를 유지한다.
    if (!content.current?.contains(document.activeElement)) reveal(active, content.current, mirror.current);
    return () => { CSS.highlights?.delete("note-current"); };
  }, [active, content]);

  function step(direction: number) {
    if (!matches.length) return;
    if (matches.length === 1) return reveal(matches[0], content.current, mirror.current);
    setIndex(current => (current + direction + matches.length) % matches.length);
  }

  function dismiss() {
    const viewer = content.current?.querySelector<HTMLElement>("#note-viewer");
    const body = viewer ?? content.current?.querySelector<HTMLElement>("#note-body");
    if (active && mirror.current) {
      mirror.current.source.setSelectionRange(active.startOffset, active.endOffset);
    } else if (active && body?.contains(active.startContainer) && (viewer || body.isContentEditable)) {
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(active);
    }
    body?.focus({ preventScroll: true });
    close();
  }

  if (pending) return null;
  return (
    <div ref={bar} tabIndex={-1} role="search" aria-label={t.label} className="flex shrink-0 items-center justify-end gap-1 border-b border-border px-3 py-2 outline-none"
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape") {
          event.preventDefault();
          dismiss();
        } else if (event.key === "Enter" && (event.target === input.current || event.target === bar.current)) {
          event.preventDefault();
          step(event.shiftKey ? -1 : 1);
        }
      }}
    >
      <style>{`
        ::highlight(note-match) { background-color: #fef08a; color: #292524; }
        ::highlight(note-current) { background-color: #fb923c; color: #1c1917; }
      `}</style>
      <InputGroup className="max-w-sm">
        <InputGroupInput ref={input} autoFocus={!initialQuery} type="search" aria-label={t.label} placeholder={t.label}
          value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" />
        <InputGroupAddon align="inline-end">
          <InputGroupText role="status" className="text-xs tabular-nums">
            {query.trim() && (matches.length ? `${index + 1} / ${matches.length}` : t.empty)}
          </InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <Button size="icon-sm" variant="ghost" aria-label={t.previous} title={`${t.previous} (Shift+Enter)`}
        disabled={!matches.length} onClick={() => step(-1)}><CaretUpIcon /></Button>
      <Button size="icon-sm" variant="ghost" aria-label={t.next} title={`${t.next} (Enter)`}
        disabled={!matches.length} onClick={() => step(1)}><CaretDownIcon /></Button>
      <Button size="icon-sm" variant="ghost" aria-label={t.close} title={`${t.close} (Esc)`}
        onClick={dismiss}><XIcon /></Button>
    </div>
  );
}

export function useNoteFind(searchQuery: string | null, enabled = true) {
  const t = useMessages().find;
  const [request, setRequest] = useState<{ query: string; key: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setRequest(null), []);
  useEffect(() => {
    if (!enabled || !searchQuery) return;
    const revisit = () => setRequest(previous => ({ query: searchQuery, key: (previous?.key ?? 0) + 1 }));
    const frame = requestAnimationFrame(revisit);
    document.addEventListener(REVISIT_SEARCH_RESULT, revisit);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener(REVISIT_SEARCH_RESULT, revisit);
    };
  }, [enabled, searchQuery]);

  useEffect(() => {
    if (!enabled) return;
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
          !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f") return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      event.preventDefault();
      setRequest(previous => previous ?? { query: "", key: 0 });
      input.current?.select();
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [enabled]);
  return {
    content,
    button: enabled && (
      <Button type="button" variant="outline" size="icon-sm" aria-label={t.label}
        title={`${t.label} (Ctrl/⌘+F)`} aria-keyshortcuts="Control+F Meta+F"
        aria-expanded={!!request} onClick={() => setRequest(request ? null : { query: "", key: 0 })}>
        <MagnifyingGlassIcon />
      </Button>
    ),
    bar: request && <FindBar key={request.key} initialQuery={request.query}
      content={content} input={input} close={close} />,
  };
}
