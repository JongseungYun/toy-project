import { matchRanges } from "./search";

// 인라인 서식이 섞인 한 문구도 검색할 수 있게 문자열의 위치를 원래 텍스트 노드에 연결한다.
function appendMatches(nodes: Text[], query: string, results: Range[]) {
  if (!nodes.length) return;
  const text = nodes.map(node => node.data).join("");
  let index = 0;
  let offset = 0;
  for (const { start, end } of matchRanges(text, query)) {
    while (offset + nodes[index].length <= start) {
      offset += nodes[index++].length;
    }
    const range = document.createRange();
    range.setStart(nodes[index], start - offset);
    while (offset + nodes[index].length < end) {
      offset += nodes[index++].length;
    }
    range.setEnd(nodes[index], end - offset);
    results.push(range);
  }
}

const boundary = /^(P|DIV|H[1-6]|LI|BR|HR|PRE|BLOCKQUOTE|TD|TH|IMG|TR)$/;

export function findNoteRanges(root: Element, query: string): Range[] {
  const results: Range[] = [];
  if (!query.trim()) return results;
  if (root instanceof SVGSVGElement) {
    // 선택·지우개가 쓰는 투명한 복제본은 요소 안의 하위 그룹에 있다.
    for (const label of root.querySelectorAll('[data-kind="text"]:not([display="none"]) > text')) {
      if (label.firstChild instanceof Text) appendMatches([label.firstChild], query, results);
    }
    return results;
  }
  const nodes: Text[] = [];
  function flush() {
    appendMatches(nodes, query, results);
    nodes.length = 0;
  }
  function visit(parent: Element) {
    for (const child of parent.childNodes) {
      if (child instanceof Text) {
        nodes.push(child);
      } else if (child instanceof Element) {
        const separate = boundary.test(child.tagName);
        if (separate) flush();
        visit(child);
        if (separate) flush();
      }
    }
  }
  visit(root);
  flush();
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
