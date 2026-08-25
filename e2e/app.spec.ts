import { expect, test } from "@playwright/test";

test("administrator can log in and view the protection single-line diagram", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("管理员密码").fill(process.env.E2E_ADMIN_PASSWORD ?? "admin");
  await page.getByRole("button", { name: /连接本地控制面/ }).click();
  await expect(page.getByRole("heading", { name: "预算保护单线图" })).toBeVisible();
  await expect(page.getByText("GUARD API")).toBeVisible();
});

test("wallet configuration keeps automation dry-run by default", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("管理员密码").fill(process.env.E2E_ADMIN_PASSWORD ?? "admin");
  await page.getByRole("button", { name: /连接本地控制面/ }).click();
  const menu = page.getByRole("button", { name: "打开导航" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: "钱包" }).click();
  await page.getByRole("button", { name: /添加钱包/ }).click();
  await expect(page.getByText("新钱包始终从 Dry-run 开始。")).toBeVisible();
});
