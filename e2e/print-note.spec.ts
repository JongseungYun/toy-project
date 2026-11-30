import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { signUpAndEnter } from "./support/account";

async function openNote(page: Page, format: string) {
  await signUpAndEnter(page);
  await page.getByRole("button", { name: "새 노트 만들기" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: format }).click();
  await expect(page.getByTestId("note-body")).toBeVisible();
}

async function printSheet(page: Page) {
  // 시스템 대화상자만 대체한다. 출력 본문은 앱 버튼으로 준비하고 PDF는 Chromium이 만든다.
  await page.evaluate(() => {
    window.print = () => document.documentElement.setAttribute("data-print-requested", "true");
  });
  await page.getByRole("button", { name: "인쇄·PDF 저장" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-print-requested", "true");
  await page.emulateMedia({ media: "print" });
  const sheet = page.locator(".note-print");
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId("note-header")).toBeHidden();
  return sheet;
}

async function pdfPages(page: Page, info: TestInfo, name: string) {
  const pdf = await page.pdf({ format: "A4", printBackground: true, path: info.outputPath(name + ".pdf") });
  return pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
}

test("R18: 일반 문서의 현재 제목·표·이미지·긴 본문을 여러 장으로 인쇄한다", async ({ page }, info) => {
  await openNote(page, "일반 문서");
  await page.getByLabel("노트 제목", { exact: true }).fill("현장 기록");
  await page.getByTestId("note-body").evaluate(el => {
    const sample = document.createElement("canvas");
    sample.width = 120; sample.height = 40;
    const ctx = sample.getContext("2d")!;
    ctx.fillStyle = "#207966"; ctx.fillRect(0, 0, 120, 40);
    const entries = Array.from({ length: 96 }, (_, n) => `<p>점검 기록 ${n + 1} — 현장에서 확인한 내용</p>`).join("");
    el.innerHTML = '<table><thead><tr><th>확인 항목</th></tr></thead><tbody><tr><td>본문 표</td></tr></tbody></table>'
      + `<img src="${sample.toDataURL("image/webp")}" alt="현장 사진">` + entries + "<p>마지막 확인 문구</p>";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const sheet = await printSheet(page);
  await expect(sheet.getByRole("heading", { name: "현장 기록" })).toBeVisible();
  await expect(sheet.getByRole("cell", { name: "본문 표" })).toBeVisible();
  await expect(sheet.getByAltText("현장 사진")).toBeVisible();
  expect(await pdfPages(page, info, "document")).toBeGreaterThan(1);
  await page.emulateMedia({ media: "screen" });
  await expect(page.getByTestId("note-body")).toContainText("마지막 확인 문구");
});

test("R18: 뷰어를 끈 Markdown과 비로그인 공유 링크에서 읽기 형태로 인쇄한다", async ({ page, browser }, info) => {
  await openNote(page, "Markdown");
  await page.getByLabel("노트 제목", { exact: true }).fill("업무 인수인계");
  await page.getByRole("button", { name: "뷰어", exact: true }).click();
  const src = "## 인계 항목\n\n- [x] 일정 확인\n\n```txt\n" + "Reference".repeat(30) + "\n```\n\n문서 끝";
  await page.getByTestId("note-body").fill(src);
  const sheet = await printSheet(page);
  await expect(sheet.getByRole("heading", { name: "인계 항목" })).toBeVisible();
  await expect(sheet.getByRole("checkbox")).toBeChecked();
  expect(await pdfPages(page, info, "markdown")).toBe(1);
  await page.emulateMedia({ media: "screen" });
  await expect(page.getByTestId("md-viewer")).toHaveCount(0);
  await expect(page.getByTestId("note-body")).toHaveValue(src);
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "saved", { timeout: 20000 });
  await page.getByRole("button", { name: "공유", exact: true }).click();
  await page.getByTestId("start-sharing").click();
  const guest = await browser.newContext({ locale: "ko-KR" });
  try {
    const shared = await guest.newPage();
    await shared.goto(await page.getByTestId("share-link").inputValue());
    await expect(shared.getByRole("button", { name: "인쇄·PDF 저장" })).toBeVisible();
    await shared.emulateMedia({ media: "print" });
    await expect(shared.locator("header button")).toBeHidden();
    await expect(shared.locator("footer")).toBeHidden();
    await expect(shared.getByRole("heading", { name: "인계 항목" })).toBeVisible();
    expect(await pdfPages(shared, info, "shared")).toBe(1);
  } finally {
    await guest.close();
    await page.getByRole("button", { name: "공유 중지" }).click();
  }
});

test("R18: 확장한 그림판 전체를 벡터 그림 한 장으로 인쇄한다", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openNote(page, "그림판");
  await page.getByLabel("노트 제목", { exact: true }).fill("현장 배치도");
  await page.getByRole("button", { name: "사각형", exact: true }).click();
  const box = (await page.getByTestId("note-body").boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 750, box.y + 300, { steps: 4 });
  await page.mouse.up();
  await page.getByRole("button", { name: "글상자", exact: true }).click();
  await page.mouse.click(box.x + 635, box.y + 265);
  await page.getByLabel("글상자 내용").fill("오른쪽 끝");
  await page.getByLabel("글상자 내용").press("Enter");
  const sheet = await printSheet(page);
  await expect(sheet.locator("svg text")).toHaveText("오른쪽 끝");
  expect(await sheet.locator("svg").evaluate((el: SVGSVGElement) => el.viewBox.baseVal.width)).toBeGreaterThan(620);
  expect(await pdfPages(page, info, "canvas")).toBe(1);
});
