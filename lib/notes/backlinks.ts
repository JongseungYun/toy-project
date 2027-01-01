import { fromHtml } from "hast-util-from-html";
import type { RootContent as HtmlNode } from "hast";
import type { RootContent as MarkdownNode } from "mdast";
import { parseMarkdown } from "./markdown-tree";
import { linkedNoteId } from "./note-link";
import type { NoteContent, NoteFormat } from "./types";

/** 주소를 인용한 글·코드·이미지는 제외하고 실제로 열리는 링크만 확인한다. */
export function linksToNote(format: NoteFormat, content: NoteContent, target: string): boolean {
  if (format === "doc" && "html" in content && typeof content.html === "string") {
    function matches(node: HtmlNode): boolean {
      if (node.type !== "element") return false;
      if (node.tagName === "a" && typeof node.properties.href === "string") {
        return linkedNoteId(node.properties.href) === target;
      }
      return node.children.some(matches);
    }
    return fromHtml(content.html, { fragment: true }).children.some(matches);
  }
  if (format === "markdown" && "source" in content && typeof content.source === "string") {
    const definitions = new Map<string, string>();
    const references = new Set<string>();
    function matches(node: MarkdownNode): boolean {
      if (node.type === "link") return linkedNoteId(node.url) === target;
      if (node.type === "linkReference") references.add(node.identifier);
      if (node.type === "definition" && !definitions.has(node.identifier)) {
        definitions.set(node.identifier, node.url);
      }
      return "children" in node && node.children.some(matches);
    }
    if (parseMarkdown(content.source).children.some(matches)) return true;
    return [...references].some(key => linkedNoteId(definitions.get(key)) === target);
  }
  return false;
}
