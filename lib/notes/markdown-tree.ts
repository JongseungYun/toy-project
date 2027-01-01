import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { Definition, Link, RootContent } from "mdast";

const parser = unified().use(remarkParse).use(remarkGfm);

export function parseMarkdown(source: string) {
  return parser.parse(source);
}

/** 실제 링크와 사용 중인 첫 번째 참조 정의를 원문 순서대로 반환한다. */
export function markdownLinks(source: string) {
  const candidates: (Link | Definition)[] = [];
  const references = new Set<string>();
  const definitions = new Set<string>();
  function visit(node: RootContent) {
    if (node.type === "link") candidates.push(node);
    if (node.type === "linkReference") references.add(node.identifier);
    if (node.type === "definition" && !definitions.has(node.identifier)) {
      definitions.add(node.identifier);
      candidates.push(node);
    }
    if ("children" in node) node.children.forEach(visit);
  }
  parseMarkdown(source).children.forEach(visit);
  return candidates.filter(node => node.type === "link" || references.has(node.identifier));
}
