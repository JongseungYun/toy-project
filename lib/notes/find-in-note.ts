import { matchRanges } from "./search";

export function textRanges(node: Text, matches: { start: number; end: number }[]) {
  return matches.map(({ start, end }) => {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    return range;
  });
}

const boundary = /^(P|DIV|H[1-6]|LI|BR|HR|PRE|BLOCKQUOTE|TD|TH|TR)$/;

export function findNoteRanges(root: Element, query: string): Range[] {
  const results: Range[] = [];
  if (!query.trim()) return results;
  if (root instanceof SVGSVGElement) {
    // 선택·지우개가 쓰는 투명한 복제본은 요소 안의 하위 그룹에 있다.
    for (const label of root.querySelectorAll('[data-kind="text"]:not([display="none"]) > text')) {
      const node = label.firstChild;
      if (node instanceof Text) results.push(...textRanges(node, matchRanges(node.data, query)));
    }
    return results;
  }
  // 보관함처럼 문단 경계는 공백으로, 인라인 서식은 이어진 글로 검색한다.
  const nodes: { node: Text; offset: number }[] = [];
  let text = "";
  function visit(parent: Element) {
    for (const child of parent.childNodes) {
      if (child instanceof Text) {
        nodes.push({ node: child, offset: text.length });
        text += child.data;
      } else if (child instanceof Element) {
        const separate = boundary.test(child.tagName);
        if (separate) text += "\n";
        visit(child);
        if (separate) text += "\n";
      }
    }
  }
  visit(root);
  let index = 0;
  function locate(position: number) {
    while (nodes[index].offset + nodes[index].node.length <= position) index++;
    return nodes[index];
  }
  for (const { start, end } of matchRanges(text, query)) {
    const first = locate(start);
    const last = locate(end - 1);
    const range = document.createRange();
    range.setStart(first.node, start - first.offset);
    range.setEnd(last.node, end - last.offset);
    results.push(range);
  }
  return results;
}

/** 긴 문단·코드 블록에서는 문단이 아니라 일치한 줄의 실제 위치로 이동한다. */
export function revealNoteRange(range: Range, container: HTMLElement) {
  let parent = range.startContainer.parentElement;
  while (parent && parent !== container) {
    if (parent.clientHeight && (parent.scrollHeight > parent.clientHeight || parent.scrollWidth > parent.clientWidth)) {
      const rect = range.getClientRects()[0];
      if (!rect) return;
      const bounds = parent.getBoundingClientRect();
      if (rect.top < bounds.top || rect.bottom > bounds.top + parent.clientHeight) {
        parent.scrollTop += rect.top - bounds.top - (parent.clientHeight - rect.height) / 2;
      }
      if (rect.left < bounds.left || rect.right > bounds.left + parent.clientWidth) {
        parent.scrollLeft += rect.left - bounds.left - Math.max(0, (parent.clientWidth - rect.width) / 2);
      }
    }
    parent = parent.parentElement;
  }
}
