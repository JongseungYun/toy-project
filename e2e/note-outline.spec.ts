import { expect, test } from "@playwright/test";
import { createDocNote, signUpAndEnter } from "./support/account";

test("일반 문서에서 제목을 만들고 같은 이름의 두 번째 제목으로 이동한다", async ({ page }) => {
  await signUpAndEnter(page);
  await createDocNote(page);
  const body = page.getByTestId("note-body");
  const outline = page.getByRole("button", { name: "목차", exact: true });
  await outline.click();
  await expect(page.getByText("본문에 제목을 추가하면 여기에 표시됩니다.")).toBeVisible();
  await page.keyboard.press("Escape");
  await body.fill("결정 사항");
  await page.getByRole("combobox", { name: "문단 스타일" }).click();
  await page.getByRole("option", { name: "제목 2", exact: true }).click();
  await expect(body.locator("h2")).toHaveText("결정 사항");
  await body.press("End");
  await body.press("Enter");
  await body.evaluate(() => {
    document.execCommand("insertHTML", false, "<p>회의 메모</p>".repeat(80) + "<h3>결정 사항</h3>");
  });
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "saved");
  await page.reload();
  await outline.click();
  const matches = page.getByRole("button", { name: "결정 사항", exact: true });
  await expect(matches).toHaveCount(2);
  await matches.last().click();
  await expect(body.locator("h3")).toBeInViewport();
  await expect(body.locator("h2")).not.toBeInViewport();
  await expect(body).toBeFocused();
});

test("좁은 화면에서 Markdown 목차가 뷰어와 원문의 해당 위치로 이동한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUpAndEnter(page);
  await page.getByRole("button", { name: "새 노트 만들기" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Markdown" }).click();
  const body = page.getByTestId("note-body");
  const source = "# 회의\n\n~~~\n# 코드 예시\n~~~\n\n" + "회의 메모\n\n".repeat(100) + "**다음 할 일**\n----------\n";
  await body.fill(source);
  const outline = page.getByRole("button", { name: "목차", exact: true });
  for (const viewerOn of [true, false]) {
    if (!viewerOn) await page.getByRole("button", { name: "뷰어", exact: true }).click();
    await outline.click();
    await expect(page.getByRole("button", { name: "코드 예시" })).toHaveCount(0);
    await page.getByRole("button", { name: "다음 할 일" }).click();
    if (viewerOn) {
      await expect(page.getByTestId("md-viewer").getByRole("heading", { name: "다음 할 일" })).toBeInViewport();
    } else {
      await expect(body).toBeFocused();
      expect(await body.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(source.indexOf("**다음"));
      expect(await body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
      await expect(body).toHaveValue(source);
      await outline.click();
      await page.getByRole("button", { name: "회의", exact: true }).click();
      await expect.poll(() => body.evaluate(el => el.scrollTop)).toBe(0);
    }
  }
});
