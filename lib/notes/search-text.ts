import { fromHtml } from "hast-util-from-html";
import { toText } from "hast-util-to-text";
import { markdownSearchText } from "./markdown-search";
import { parseCanvasElements } from "./canvas";
import { normalizeSearchText } from "./search";
import type { NoteContent, NoteFormat } from "./types";

/** 본문 전체에서 글만 추출한다. 목록 미리보기의 길이 제한과는 무관하다. */
export function searchableText(
  format: NoteFormat,
  content: NoteContent,
): string {
  if (
    format === "doc" &&
    "html" in content &&
    typeof content.html === "string"
  ) {
    return normalizeSearchText(
      toText(fromHtml(content.html, { fragment: true })),
    );
  }
  if (
    format === "markdown" &&
    "source" in content &&
    typeof content.source === "string"
  ) {
    return normalizeSearchText(markdownSearchText(content.source, value =>
      toText(fromHtml(value, { fragment: true })),
    ));
  }
  if (format === "canvas" && "elements" in content) {
    return normalizeSearchText(
      parseCanvasElements(content.elements)
        .filter((element) => element.kind === "text")
        .map((element) => element.text)
        .join("\n"),
    );
  }
  return "";
}
