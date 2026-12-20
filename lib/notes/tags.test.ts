import { expect, it } from "vitest";
import { hasTag, normalizeTag, tagFromParam } from "./tags";
import { libraryHref, noteHref } from "./library-view";
import { resolveSort } from "./sort";

it("해시와 여분 공백을 정리하고 한글 조합 및 영문 대소문자 차이를 처리한다", () => {
  expect(normalizeTag(" # #회의   내용 ".normalize("NFD"))).toBe("회의 내용");
  expect(normalizeTag(" C# ")).toBe("C#");
  expect(hasTag(["Project", "회의 내용"], "project")).toBe(true);
  expect(hasTag(["회의 내용"], "회의")).toBe(false);
  expect(tagFromParam(["태그"])).toBe("");
  expect(tagFromParam("#  ")).toBe("");
  expect(tagFromParam("가".repeat(33))).toBe("");
});

it("전체 목록과 노트 주소에 태그 이름과 정렬을 보존한다", () => {
  const tag = "C# & C++";
  const sort = resolveSort({ sort: "title" });
  for (const href of [libraryHref("all", sort, null, tag), noteHref("note", "all", sort, tag)]) {
    const params = new URL(href, "https://example.org").searchParams;
    expect(params.get("view")).toBe("all");
    expect(params.get("tag")).toBe(tag);
    expect(params.get("sort")).toBe("title");
    expect(params.get("dir")).toBe("asc");
  }
});
