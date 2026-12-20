import { describe, expect, it } from "vitest";
import { backupHtml } from "./backup-html";
import { previewFromMarkdown } from "./display";
import { linkAddress, linkedNoteId, noteHref } from "./note-link";
import { sanitizeHtml } from "./sanitize";
import { webAddress } from "./web-address";

const id = "01234567-89ab-4cde-8123-0123456789ab";
const href = noteHref(id);

describe("내 노트 링크", () => {
  it("노트 한 장의 상대 주소만 내부 링크로 처리한다", () => {
    expect(linkedNoteId(href)).toBe(id);
    expect(linkAddress(href)).toBe(href);
    expect(webAddress(href)).toBeNull();
    for (const other of ["/notes/abc", "/notes/", href + "/edit", href + "?next=/", "//example.com" + href, "javascript:alert(1)"]) {
      expect(linkAddress(other)).toBeNull();
    }
    const web = "https://example.com" + href;
    expect(linkedNoteId(web)).toBeNull();
    expect(linkAddress(web)).toBe(web);
  });

  it("Markdown 미리보기와 제목에 긴 주소 대신 문구를 사용한다", () => {
    expect(previewFromMarkdown(`[도면 \\[초안\\]](${href})`)).toBe("도면 [초안]");
  });

  it("백업의 주소와 공유 화면의 문구·서식·외부 링크를 유지한다", () => {
    const internal = `<a href="${href}"><b>다른 문서</b></a>`;
    const external = `<a href="https://example.com${href}">외부</a>`;
    expect(backupHtml(internal)).toBe(internal);
    expect(sanitizeHtml(internal + external)).toBe("<a><b>다른 문서</b></a>" + external);
  });
});
