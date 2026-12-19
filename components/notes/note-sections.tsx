"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { CaretDownIcon, CaretRightIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/components/i18n-provider";
import { format } from "@/lib/i18n/messages";
import {
  HEADING_SELECTOR,
  REVEAL_SECTION,
  headingLabel,
  sectionNodes,
  unwrapSectionText,
  wrapSectionText,
} from "@/lib/notes/note-sections";

type Control = {
  index: number;
  label: string;
  top: number;
  left: number;
  collapsed: boolean;
  toggle: () => void;
};

/** 편집기의 HTML에 숨김 속성을 남기지 않고 해당 형제 범위에만 적용한다. */
function sectionRule(root: HTMLElement, heading: HTMLElement, last: Element) {
  const position = (element: Element) => Array.prototype.indexOf.call(element.parentElement!.children, element) + 1;
  let path = "";
  for (let parent = heading.parentElement; parent && parent !== root; parent = parent.parentElement) {
    path = ` > :nth-child(${position(parent)})${path}`;
  }
  return `#${root.id}${path} > :nth-child(n+${position(heading) + 1}):nth-child(-n+${position(last)}) { display: none !important; }`;
}

export function NoteSections({ body }: { body: RefObject<HTMLDivElement | null> }) {
  const t = useMessages().outline;
  const layer = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLStyleElement>(null);
  const [controls, setControls] = useState<Control[]>([]);

  useLayoutEffect(() => {
    const root = body.current!;
    const overlay = layer.current!;
    const style = sheet.current!;
    const folded = new Map<HTMLElement, string>();
    let frame = 0;

    function refresh() {
      const headings = Array.from(root.querySelectorAll<HTMLElement>(HEADING_SELECTOR));
      const sections = headings.map(heading => ({ heading, label: headingLabel(heading), nodes: sectionNodes(heading) }));
      const rules: string[] = [];
      for (const heading of folded.keys()) {
        if (!root.contains(heading)) folded.delete(heading);
      }
      for (const { heading, label, nodes } of sections) {
        if (!folded.has(heading)) continue;
        // Markdown을 다시 렌더링하면 다른 제목이 기존 DOM 요소를 재사용할 수 있다.
        if (!label || !nodes.length || (!root.isContentEditable && folded.get(heading) !== label)) {
          folded.delete(heading);
          continue;
        }
        const blocks = nodes.map(node => node instanceof Text ? wrapSectionText(node) : node);
        rules.push(sectionRule(root, heading, blocks[blocks.length - 1]));
      }
      const css = rules.join("\n");
      if (style.textContent !== css) style.textContent = css;
      if (!folded.size && root.isContentEditable) unwrapSectionText(root);

      const origin = overlay.getBoundingClientRect();
      const next: Control[] = [];
      sections.forEach(({ heading, label, nodes }, index) => {
        if (!label || !nodes.length || !heading.getClientRects().length) return;
        const bounds = heading.getBoundingClientRect();
        const line = parseFloat(getComputedStyle(heading).lineHeight) || bounds.height;
        next.push({
          index,
          label,
          top: bounds.top - origin.top + line / 2 - 12,
          left: Math.max(0, bounds.left - origin.left - 26),
          collapsed: folded.has(heading),
          toggle() {
            if (folded.has(heading)) folded.delete(heading);
            else folded.set(heading, label);
            refresh();
          },
        });
      });
      setControls(next);
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    }
    function reveal(event: Event) {
      const target = (event as CustomEvent<Node>).detail;
      let changed = false;
      for (const heading of folded.keys()) {
        if (heading === target || sectionNodes(heading).some(node => node.contains(target))) {
          folded.delete(heading);
          changed = true;
        }
      }
      if (changed) refresh();
    }

    // 브라우저가 접힌 섹션 양쪽의 문단을 합치면서 사이의 본문까지 지울 수 있다.
    function beforeInput(event: InputEvent) {
      if (!folded.size) return;
      const count = folded.size;
      for (const target of event.getTargetRanges()) {
        if (target.collapsed && event.inputType !== "insertParagraph") continue;
        const range = document.createRange();
        range.setStart(target.startContainer, target.startOffset);
        range.setEnd(target.endContainer, target.endOffset);
        for (const heading of folded.keys()) {
          if (sectionNodes(heading).some(node => range.intersectsNode(node))) {
            event.preventDefault();
            folded.delete(heading);
          } else if (event.inputType === "insertParagraph" && heading.contains(target.startContainer)) {
            folded.delete(heading);
          }
        }
      }
      if (folded.size !== count) refresh();
    }

    const changes = new MutationObserver(schedule);
    changes.observe(root, { childList: true, subtree: true, characterData: true, attributes: true });
    const sizes = new ResizeObserver(schedule);
    sizes.observe(root);
    root.addEventListener("load", schedule, true);
    root.addEventListener("beforeinput", beforeInput);
    root.addEventListener(REVEAL_SECTION, reveal);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      changes.disconnect();
      sizes.disconnect();
      root.removeEventListener("load", schedule, true);
      root.removeEventListener("beforeinput", beforeInput);
      root.removeEventListener(REVEAL_SECTION, reveal);
      if (root.isContentEditable) unwrapSectionText(root);
    };
  }, [body]);

  return (
    <div ref={layer} className="pointer-events-none absolute inset-0">
      <style ref={sheet} />
      {controls.map(control => {
        const label = format(control.collapsed ? t.expand : t.collapse, { title: control.label });
        return (
          <Button key={control.index} type="button" variant="ghost" size="icon-xs"
            className="pointer-events-auto absolute text-muted-foreground aria-[expanded=false]:text-primary"
            style={{ top: control.top, left: control.left }}
            aria-label={label} title={label} aria-expanded={!control.collapsed} onClick={control.toggle}>
            {control.collapsed ? <CaretRightIcon weight="bold" /> : <CaretDownIcon />}
          </Button>
        );
      })}
    </div>
  );
}
