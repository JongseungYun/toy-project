import { expect, test, type Page } from "@playwright/test";
import { signUpAndEnter } from "./support/account";

const wait = { timeout: 20_000 };

async function createMarkdown(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "새 노트 만들기" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Markdown" }).click();
  await page.getByLabel("노트 제목", { exact: true }).fill(title);
  return new URL(page.url()).pathname;
}

async function saveBody(page: Page, source: string) {
  const state = page.getByTestId("save-state");
  const before = await state.getAttribute("data-saved-count");
  await page.getByTestId("note-body").fill(source);
  await expect(state).not.toHaveAttribute("data-saved-count", before ?? "0", wait);
  await expect(state).toHaveAttribute("data-state", "saved", wait);
}

test("다른 탭에 저장한 링크를 노트별로 모으고 삭제·이름 변경을 반영한다", async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  await signUpAndEnter(page);
  const target = await createMarkdown(page, "기준 문서");
  await saveBody(page, `[자기 자신](${target})`);
  const panel = page.getByTestId("note-backlinks");
  const links = panel.getByRole("link");
  const editor = await context.newPage();
  const source = await createMarkdown(editor, "참조 문서");
  await saveBody(editor, `[처음](${target}) [다시](${target})`);
  await expect(links).toHaveCount(1, wait);
  await expect(links).toHaveAttribute("href", source);
  await expect(links).toContainText("참조 문서");

  await editor.getByLabel("노트 제목", { exact: true }).fill("새 이름");
  await expect(links).toContainText("새 이름", wait);
  await saveBody(editor, `코드 예시 \`[참조](${target})\``);
  await expect(panel).toHaveCount(0, wait);
  await saveBody(editor, `[문서][ref]\n\n[ref]: ${target}`);
  await expect(links).toHaveCount(1, wait);

  await page.getByRole("button", { name: "공유", exact: true }).click();
  await page.getByTestId("start-sharing").click();
  const guest = await browser.newPage();
  try {
    await guest.goto(await page.getByTestId("share-link").inputValue());
    await expect(guest.getByTestId("shared-body")).toHaveText("자기 자신");
    await expect(guest.getByTestId("note-backlinks")).toHaveCount(0);
    await expect(guest.getByText("새 이름")).toHaveCount(0);
  } finally {
    await guest.close();
    await page.getByRole("button", { name: "공유 중지" }).click();
    await page.keyboard.press("Escape");
  }

  await saveBody(page, "다시 편집");
  await page.getByTestId("note-body").fill("바로 이동해도 저장");
  await links.press("Enter");
  await expect(page).toHaveURL(source, wait);
  await page.goto(target);
  await expect(page.getByTestId("note-body")).toHaveValue("바로 이동해도 저장");
});
