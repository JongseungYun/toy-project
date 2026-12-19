import type { Root, RootContent } from "mdast";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { matchRanges } from "./search";

const parser = unified().use(remarkParse).use(remarkGfm);

// 보관함에서 읽은 표시 문구를 뷰어가 꺼진 노트의 원문 위치에도 연결한다.
export function markdownSearchText(
  source: string,
  htmlText: (value: string) => string,
  onText?: (value: string, offset: number, sourceOffset: number) => void,
) {
  let text = "";
  function visit(node: Root | RootContent) {
    if (node.type === "image" || node.type === "imageReference" || node.type === "definition") return;
    if ("children" in node) {
      const separate = ["root", "list", "listItem", "blockquote", "table", "tableRow"].includes(node.type);
      node.children.forEach((child, index) => {
        if (index && separate) text += "\n";
        visit(child);
      });
    } else if (node.type === "break") {
      text += "\n";
    } else if ("value" in node) {
      const value = node.type === "html" ? htmlText(node.value) : node.value;
      if (onText && value && node.position) {
        const start = node.position.start.offset ?? 0;
        // 인라인 코드와 코드 블록은 구분자 뒤에서 실제 내용이 시작된다.
        const raw = source.slice(start, node.position.end.offset);
        onText(value, text.length, start + Math.max(0, raw.indexOf(value)));
      }
      text += value;
    }
  }
  visit(parser.parse(source));
  return text;
}

export function markdownSourceMatches(source: string, query: string) {
  const parts: { offset: number; sourceOffset: number }[] = [];
  const text = markdownSearchText(source, value => value, (_, offset, sourceOffset) => {
    parts.push({ offset, sourceOffset });
  });
  let index = 0;
  function position(at: number) {
    while (parts[index + 1]?.offset <= at) index++;
    const part = parts[index];
    return part.sourceOffset + at - part.offset;
  }
  return matchRanges(text, query).map(({ start, end }) => ({
    start: position(start),
    end: position(end - 1) + 1,
  }));
}
