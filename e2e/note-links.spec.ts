import { expect, test, type Browser, type Page } from "@playwright/test";
import { createDocNote, signUpAndEnter } from "./support/account";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const saved = (page: Page) => expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "saved", { timeout: 20000 });

async function chooseNote(page: Page, query: string, title: string) {
  await button(page, "링크").click();
  const popup = page.locator('[data-slot="popover-content"]').filter({ hasText: "웹 주소" });
  await popup.getByText("내 노트", { exact: true }).first().click();
  const input = popup.getByRole("searchbox");
  await input.fill("없는 검색어");
  await expect(popup.getByText("일치하는 노트가 없어요.")).toBeVisible({ timeout: 15000 });
  await input.fill(query);
  await popup.getByRole("button").filter({ hasText: title }).click();
}

async function expectSharedText(page: Page, browser: Browser, text: string) {
  await button(page, "공유").click();
  await page.getByTestId("start-sharing").click();
  const guest = await browser.newPage();
  try {
    await guest.goto(await page.getByTestId("share-link").inputValue());
    const reader = guest.getByTestId("shared-body");
    await expect(reader).toHaveText(text);
    await expect(reader.locator("a[href]")).toHaveCount(0);
  } finally {
    await guest.close();
    await button(page, "공유 중지").click();
    await page.keyboard.press("Escape");
  }
}

test("일반 문서에서 폴더로 찾아 선택한 글에 연결하고, 바로 이동한 뒤 이름을 바꿔도 같은 노트를 연다", async ({ page, browser }) => {
  test.setTimeout(150000);
  await signUpAndEnter(page);
  await button(page, "새 폴더").click();
  await page.getByLabel("폴더 이름").fill("업무");
  await button(page, "만들기").click();
  await page.getByTestId("folder-item").filter({ hasText: "업무" }).click();
  await expect(page.getByRole("navigation", { name: "폴더 경로" })).toContainText("업무");
  await createDocNote(page);
  const title = page.getByLabel("노트 제목", { exact: true });
  await title.fill("상세 일정");
  await saved(page);
  const target = new URL(page.url()).pathname;
  await page.goto("/");
  await createDocNote(page);
  const body = page.getByTestId("note-body");
  await body.fill("참고 자료");
  await body.press("Control+a");
  await chooseNote(page, "업무", "상세 일정");
  const anchor = body.locator("a");
  await expect(anchor).toHaveAttribute("href", target);
  await expect(anchor).toHaveText("참고 자료");
  await anchor.click();
  await expect(page).toHaveURL(target, { timeout: 20000 });
  await expect(page.getByTestId("note-backlinks").getByRole("link")).toContainText("참고 자료", { timeout: 15000 });
  await title.fill("변경된 일정");
  await saved(page);
  await page.goBack();
  await page.reload();
  await expect(anchor).toHaveAttribute("href", target);
  await expectSharedText(page, browser, "참고 자료");
  await anchor.click();
  await expect(title).toHaveValue("변경된 일정", { timeout: 15000 });
});

test("Markdown에 그림판 제목을 삽입하고 뷰어로 이동하며 휴지통에 보낸 뒤에는 현재 노트에 남는다", async ({ page, browser }) => {
  await signUpAndEnter(page);
  await button(page, "새 노트 만들기").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "그림판" }).click();
  await page.getByLabel("노트 제목", { exact: true }).fill("도면 [초안]");
  await saved(page);
  const target = new URL(page.url()).pathname;
  await page.goto("/");
  await button(page, "새 노트 만들기").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Markdown" }).click();
  const body = page.getByTestId("note-body");
  await body.click();
  const origin = new URL(page.url()).pathname;
  await chooseNote(page, "도면", "도면 [초안]");
  await expect(body).toHaveValue(`[도면 \\[초안\\]](${target})`);
  const link = page.getByTestId("md-viewer").getByRole("link", { name: "도면 [초안]" });
  await link.click();
  await expect(page).toHaveURL(target, { timeout: 20000 });
  await expect(page.getByTestId("note-backlinks").getByRole("link")).toHaveAttribute("href", origin, { timeout: 15000 });
  await button(page, "휴지통으로 보내기").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "휴지통으로 보내기" }).click();
  await page.waitForURL("/");
  await page.goto(origin);
  await expect(page.getByRole("separator", { name: "원문과 뷰어 크기 조절" })).toHaveAttribute("aria-orientation", "vertical");
  await link.click();
  await expect(page.getByRole("alert").filter({ hasText: "연결된 노트를 열 수 없어요" })).toBeVisible();
  await expect(page).toHaveURL(origin);
  await expectSharedText(page, browser, "도면 [초안]");
  await button(page, "링크").click();
  const popup = page.locator('[data-slot="popover-content"]').filter({ hasText: "웹 주소" });
  await popup.getByText("내 노트", { exact: true }).click();
  await expect(popup.getByText("연결할 다른 노트가 없어요.")).toBeVisible({ timeout: 15000 });
});

test.describe("좁은 화면", () => {
  test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  test("빈 문서에 대상 제목을 넣고 터치로 이동한다", async ({ page }) => {
    await signUpAndEnter(page);
    await createDocNote(page);
    const title = page.getByLabel("노트 제목", { exact: true });
    await title.fill("여행 계획");
    await saved(page);
    const target = new URL(page.url()).pathname;
    await page.goto("/");
    await createDocNote(page);
    const origin = new URL(page.url()).pathname;
    const body = page.getByTestId("note-body");
    await body.tap();
    await button(page, "더보기").tap();
    await chooseNote(page, "여행", "여행 계획");
    const anchor = body.locator("a");
    await expect(anchor).toHaveText("여행 계획");
    await anchor.tap();
    await expect(page).toHaveURL(target, { timeout: 20000 });
    const panel = page.getByRole("navigation", { name: "이 노트를 참조하는 노트" });
    const toggle = panel.getByRole("button");
    await expect(toggle).toContainText("(1)", { timeout: 15000 });
    await toggle.tap();
    await expect(panel.getByRole("link")).toHaveCount(0);
    await toggle.tap();
    await expect(panel.getByRole("link")).toBeVisible();
    expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await panel.getByRole("link").tap();
    await expect(page).toHaveURL(origin, { timeout: 20000 });
  });
});
