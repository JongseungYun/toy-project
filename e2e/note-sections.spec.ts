import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { createDocNote, signUpAndEnter } from "./support/account";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function documentWithSections(page: Page, extraParagraphs = 0) {
  await signUpAndEnter(page);
  await createDocNote(page);
  const body = page.getByTestId("note-body");
  await body.evaluate((root, count) => {
    root.innerHTML = "<h1>일정</h1><p>준비물</p>" + "<p>여행 계획</p>".repeat(count) +
      "<h2>첫날</h2><p>숨은 약속</p>" +
      "<h2>둘째 날</h2><p>둘째 날 본문</p><h1>비용</h1><p>경비</p>";
    root.dispatchEvent(new Event("input", { bubbles: true }));
  }, extraParagraphs);
  return body;
}

test("제목 단계별로 접고 펼치며 목차와 검색은 이동에 필요한 섹션을 연다", async ({ page }) => {
  const body = await documentWithSections(page, 100);
  await expect(body.getByText("숨은 약속")).not.toBeInViewport();
  const original = await body.innerHTML();
  const state = page.getByTestId("save-state");
  await expect(state).not.toHaveAttribute("data-saved-count", "0", { timeout: 20000 });
  const saved = await state.getAttribute("data-saved-count");
  await button(page, "첫날 섹션 접기").press("Enter");
  await expect(body.getByText("숨은 약속")).toBeHidden();
  await expect(body.getByText("둘째 날 본문")).toBeVisible();
  await button(page, "일정 섹션 접기").click();
  await expect(body.getByText("첫날")).toBeHidden();
  await expect(body.getByText("경비")).toBeVisible();
  await button(page, "일정 섹션 펼치기").click();
  await expect(body.getByText("첫날")).toBeVisible();
  await expect(body.getByText("숨은 약속")).toBeHidden();
  await button(page, "둘째 날 섹션 접기").click();
  await button(page, "일정 섹션 접기").click();
  await button(page, "목차").click();
  await button(page, "둘째 날").click();
  await expect(body.getByText("둘째 날 본문")).toBeInViewport();
  await expect(body.getByText("숨은 약속")).toBeHidden();
  await button(page, "일정 섹션 접기").click();
  await button(page, "비용 섹션 접기").click();
  await body.press("ControlOrMeta+f");
  await page.getByRole("searchbox", { name: "노트 안에서 찾기" }).fill("숨은 약속");
  await expect(body.getByText("숨은 약속")).toBeInViewport();
  await expect(body.getByText("경비")).toBeHidden();
  expect(await body.innerHTML()).toBe(original);
  await expect(state).toHaveAttribute("data-state", "saved");
  await expect(state).toHaveAttribute("data-saved-count", saved!);
});

test("접힌 범위를 가로지르는 삭제는 숨은 내용을 먼저 펼친다", async ({ page }) => {
  const body = await documentWithSections(page);
  const original = await body.innerHTML();
  await button(page, "일정 섹션 접기").click();
  await body.getByText("비용").click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");
  await expect(body.getByText("준비물")).toBeVisible();
  expect(await body.innerHTML()).toBe(original);
  await button(page, "일정 섹션 접기").click();
  await body.getByText("일정").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Delete");
  await expect(body.getByText("준비물")).toBeVisible();
  expect(await body.innerHTML()).toBe(original);
});

test("접은 채로 다른 문단을 편집해도 전체 원문을 저장하고 내보낸다", async ({ page }) => {
  const body = await documentWithSections(page);
  await body.evaluate(root => {
    root.querySelector("h1")!.after("문단 태그 없는 글");
    root.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await button(page, "일정 섹션 접기").click();
  await expect(body.getByText("준비물")).toBeHidden();
  const state = page.getByTestId("save-state");
  const before = await state.getAttribute("data-saved-count");
  await body.getByText("경비").click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" 메모");
  await expect(body.getByText("경비 메모")).toBeVisible();
  await expect(body.getByText("준비물")).toBeHidden();
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export-note").click();
  const html = await readFile(await (await downloading).path(), "utf8");
  expect(html).toContain("문단 태그 없는 글");
  expect(html).toContain("숨은 약속");
  expect(html).not.toContain("data-section-text");
  await page.evaluate(() => {
    window.print = () => document.documentElement.setAttribute("data-print-requested", "true");
  });
  await button(page, "인쇄·PDF 저장").click();
  await expect(page.locator("html")).toHaveAttribute("data-print-requested", "true");
  await expect(page.locator(".note-print")).toContainText("숨은 약속");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(state).not.toHaveAttribute("data-saved-count", before!, { timeout: 20000 });
  await expect(state).toHaveAttribute("data-state", "saved");
  await page.reload();
  await expect(body.getByText("숨은 약속")).toBeVisible();
  await expect(body.getByText("경비 메모")).toBeVisible();
  expect(await body.innerHTML()).toContain("</h1>문단 태그 없는 글<p>");
});

test("모바일 Markdown 뷰어는 같은 제목을 따로 접고 코드 블록과 원문을 보존한다", async ({ browser }) => {
  const page = await browser.newPage({ locale: "ko-KR", viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await signUpAndEnter(page);
    await page.getByRole("button", { name: "새 노트 만들기" }).first().tap();
    await page.getByRole("dialog").getByRole("button", { name: "Markdown" }).tap();
    const source = "기록\n====\n\n## 회의\n\n첫 번째\n\n~~~\n# 코드\n~~~\n\n## 회의\n\n두 번째\n\n# 종료";
    const body = page.getByTestId("note-body");
    await body.fill(source);
    const viewer = page.getByTestId("md-viewer");
    await expect(button(page, "코드 섹션 접기")).toHaveCount(0);
    await expect(button(page, "종료 섹션 접기")).toHaveCount(0);
    await button(page, "회의 섹션 접기").first().tap();
    await expect(viewer.getByText("첫 번째")).toBeHidden();
    await expect(viewer.getByText("두 번째")).toBeVisible();
    await button(page, "기록 섹션 접기").tap();
    await expect(viewer.getByText("두 번째")).toBeHidden();
    await button(page, "기록 섹션 펼치기").tap();
    await expect(viewer.getByText("첫 번째")).toBeHidden();
    await expect(viewer.getByText("두 번째")).toBeVisible();
    await body.press("ControlOrMeta+f");
    await page.getByRole("searchbox", { name: "노트 안에서 찾기" }).fill("첫 번째");
    await expect(viewer.getByText("첫 번째")).toBeInViewport();
    await expect(body).toHaveValue(source);
    await button(page, "기록 섹션 접기").tap();
    await body.fill(source.replace("기록", "새 제목"));
    await expect(button(page, "새 제목 섹션 접기")).toBeVisible();
    await expect(viewer.getByText("첫 번째")).toBeVisible();
  } finally {
    await page.close();
  }
});
