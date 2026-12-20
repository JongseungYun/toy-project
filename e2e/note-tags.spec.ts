import { expect, test, type Page } from "@playwright/test";
import { createDocNote, signUpAndEnter } from "./support/account";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const tagInput = (page: Page) => page.getByRole("textbox", { name: "태그 이름" });

async function addTag(page: Page, value: string, label = value) {
  await tagInput(page).fill(value);
  await tagInput(page).press("Enter");
  await expect(button(page, label + " 태그 제거")).toBeEnabled({ timeout: 20000 });
}

async function filterBy(page: Page, label: string) {
  await button(page, "태그별 보기").click();
  await button(page, "#" + label).click({ timeout: 7000 });
  await expect(button(page, label + " 필터 해제")).toBeVisible({ timeout: 15000 });
}

test("R05: 여러 태그를 붙이고 중복 없이 유지하며 선택한 태그만 제거한다", async ({ page }) => {
  await signUpAndEnter(page);
  await createDocNote(page);
  const body = page.getByTestId("note-body");
  await body.fill("편집 중인 문서");
  await button(page, "노트 태그").click();
  await addTag(page, " #회의   기록 ", "회의 기록");
  await addTag(page, "Project");
  await tagInput(page).fill("project");
  await expect(page.getByText("이미 추가한 태그예요.")).toBeVisible();
  await expect(button(page, "추가")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(body).toContainText("편집 중인 문서");
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "saved", { timeout: 20000 });
  await page.reload();
  await expect(body).toContainText("편집 중인 문서");
  await expect(page.getByTestId("note-item")).toContainText("#회의 기록");
  await button(page, "노트 태그").click();
  await button(page, "Project 태그 제거").click();
  await expect(button(page, "Project 태그 제거")).toHaveCount(0, { timeout: 20000 });
  await expect(button(page, "회의 기록 태그 제거")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-saved-count", "0");
  await filterBy(page, "회의 기록");
  await expect(page.getByTestId("note-item")).toHaveCount(1);
  await expect(page.getByTestId("note-item")).not.toContainText("#Project");
});

test("R05: 그림판 태그는 휴지통에서 숨고 복원하면 다시 필터에 나타난다", async ({ page }) => {
  await signUpAndEnter(page);
  await button(page, "새 노트 만들기").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "그림판" }).click();
  await button(page, "노트 태그").click();
  await addTag(page, "도면");
  await page.keyboard.press("Escape");
  await button(page, "휴지통으로 보내기").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "휴지통으로 보내기" }).click();
  await expect(page).toHaveURL(/localhost:3000\/$/);
  await button(page, "태그별 보기").click();
  await expect(page.getByText("노트 상단의 태그 버튼으로 태그를 추가해 보세요.")).toBeVisible();
  await page.goto("/trash");
  await page.getByTestId("trash-row").getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByTestId("trash-row")).toHaveCount(0);
  await page.goto("/");
  await filterBy(page, "도면");
  await expect(page.getByTestId("note-item")).toContainText("#도면");
});

test("R05: 다른 폴더에서 태그를 재사용하고 좁은 화면에서도 필터·정렬을 유지한다", async ({ page }) => {
  test.setTimeout(150000);
  await signUpAndEnter(page);
  await createDocNote(page);
  await button(page, "노트 태그").click();
  await addTag(page, "기획");
  await page.keyboard.press("Escape");
  await page.goto("/");
  await button(page, "새 폴더").click();
  await page.getByLabel("폴더 이름").fill("업무");
  await button(page, "만들기").click();
  await page.getByTestId("folder-item").filter({ hasText: "업무" }).click();
  await expect(page.getByRole("navigation", { name: "폴더 경로" })).toContainText("업무");
  await button(page, "새 노트 만들기").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Markdown" }).click();
  await button(page, "노트 태그").click();
  await button(page, "기획").click();
  await expect(button(page, "기획 태그 제거")).toBeEnabled({ timeout: 20000 });
  await page.keyboard.press("Escape");
  await page.goto("/");
  await createDocNote(page);
  await page.goto("/");
  await page.setViewportSize({ width: 320, height: 844 });
  await filterBy(page, "기획");
  const notes = page.getByTestId("note-item");
  await expect(notes).toHaveCount(2);
  await button(page, "정렬 순서 뒤집기").click();
  await expect(page).toHaveURL(/dir=asc/);
  await notes.filter({ hasText: "내 노트 / 업무" }).click();
  await expect(page.getByTestId("md-viewer")).toBeVisible();
  expect(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(page, "목록으로").click();
  await expect(notes).toHaveCount(2);
  await expect(page).toHaveURL(/dir=asc/);
  await button(page, "기획 필터 해제").click();
  await expect(notes).toHaveCount(3);
  expect(await page.locator("aside").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
