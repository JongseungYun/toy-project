import { describe, expect, it } from "vitest";
import { linksToNote } from "./backlinks";
import { noteHref } from "./note-link";

const id = "01234567-89ab-4cde-8123-0123456789ab";
const href = noteHref(id);
const markdown = (source: string) => linksToNote("markdown", { source, viewer: false }, id);
const doc = (html: string) => linksToNote("doc", { html }, id);

describe("이 노트를 참조하는 본문", () => {
  it("일반 문서는 실제 내부 앵커만 인식한다", () => {
    expect(doc(`<table><tr><td><a href='${href}'><b>참고</b></a></td></tr></table>`)).toBe(true);
    expect(doc(`<p>${href}</p><img src="${href}"><a href="https://example.org${href}">외부</a>`)).toBe(false);
    expect(doc(`&lt;a href="${href}"&gt;코드&lt;/a&gt;`)).toBe(false);
  });
  it("Markdown의 직접 링크와 실제로 사용한 참조 링크를 인식한다", () => {
    expect(markdown(`- [링크](${href} "대상")`)).toBe(true);
    expect(markdown(`[도면][A]\n\n[a]: ${href}`)).toBe(true);
    expect(markdown(`[a]: ${href}`)).toBe(false);
    expect(markdown(`[a]\n\n[a]: https://example.org\n[a]: ${href}`)).toBe(false);
  });
  it("코드, 이미지, 절대 주소와 다른 노트는 참조로 세지 않는다", () => {
    expect(markdown(`\`[문구](${href})\`\n\n~~~md\n[코드](${href})\n~~~`)).toBe(false);
    expect(markdown(`![사진](${href})\n![사진][a]\n\n[a]: ${href}`)).toBe(false);
    expect(markdown(`[외부](https://example.org${href}) ${href}`)).toBe(false);
    expect(markdown(`[다른 노트](${href.replace("0123", "3210")})`)).toBe(false);
    expect(linksToNote("canvas", { elements: [{ kind: "text", text: href }] }, id)).toBe(false);
  });
});
