export const HEADING_SELECTOR = "h1,h2,h3,h4,h5,h6";
export const REVEAL_SECTION = "note-reveal-section";

/** 목차와 찾기가 위치를 재기 전에 가려진 본문을 동기적으로 펼친다. */
export function revealSection(node: Node) {
  node.dispatchEvent(new CustomEvent(REVEAL_SECTION, { bubbles: true, detail: node }));
}

export function headingLabel(heading: HTMLElement) {
  return heading.textContent?.trim() || heading.querySelector("img")?.alt || "";
}

export function sectionNodes(heading: HTMLElement) {
  const nodes: (HTMLElement | Text)[] = [];
  const depth = Number(heading.tagName[1]);
  for (let node = heading.nextSibling; node; node = node.nextSibling) {
    if (node instanceof HTMLElement && node.matches(HEADING_SELECTOR) && Number(node.tagName[1]) <= depth) break;
    if (node instanceof HTMLElement || (node instanceof Text && node.data.trim())) nodes.push(node);
  }
  return nodes;
}

// 일반 문서에 문단 태그 없이 붙여넣은 텍스트만 접는 동안 임시로 감싼다.
const wrapper = "span[data-section-text]";

export function wrapSectionText(node: Text) {
  const span = document.createElement("span");
  span.dataset.sectionText = "";
  node.replaceWith(span);
  span.append(node);
  return span;
}

export function unwrapSectionText(root: HTMLElement) {
  for (const span of root.querySelectorAll(wrapper)) span.replaceWith(...span.childNodes);
}

export function documentHtml(editor: HTMLElement): string {
  if (!editor.querySelector(wrapper)) return editor.innerHTML;
  const copy = editor.cloneNode(true) as HTMLElement;
  unwrapSectionText(copy);
  return copy.innerHTML;
}
