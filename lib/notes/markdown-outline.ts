import type { PhrasingContent, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const parser = unified().use(remarkParse).use(remarkGfm);

function label(node: PhrasingContent): string {
  if ("children" in node) return node.children.map(label).join("");
  if ("alt" in node) return node.alt ?? "";
  if (node.type === "html") return "";
  return "value" in node ? node.value : " ";
}

export function markdownOutline(source: string) {
  const entries: { text: string; depth: number; offset: number }[] = [];
  function visit(node: RootContent) {
    if (node.type === "heading") {
      const text = node.children.map(label).join("").trim();
      const offset = node.position?.start.offset;
      if (text && offset !== undefined) entries.push({ text, depth: node.depth, offset });
    } else if ("children" in node) {
      node.children.forEach(visit);
    }
  }
  parser.parse(source).children.forEach(visit);
  return entries;
}
