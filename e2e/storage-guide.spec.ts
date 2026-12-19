import { expect, test } from "@playwright/test";
import { signUpAndEnter } from "./support/account";

test("설정에서 보관 한도와 개별 반출 방법을 읽고 전체 백업으로 이동한다", async ({ page }) => {
  await signUpAndEnter(page);
  await page.goto("/settings");
  await expect(page.getByText("저장 용량과 자료 보관", { exact: true })).toBeVisible();
  await expect(page.getByText(/계정별 총 저장 용량.*5 MiB/)).toBeVisible();
  await expect(page.getByText(/HTML.*Markdown.*SVG.*PDF/)).toBeVisible();
  await page.getByRole("link", { name: "전체 백업·복원" }).click();
  await expect(page).toHaveURL(/#backup$/);
  await expect(page.getByRole("button", { name: "전체 백업 다운로드" })).toBeInViewport();
  await expect(page.getByText(/큰 ZIP은 이 기기에서 먼저 확인/)).toBeVisible();
});
