import { expect, test } from "@playwright/test";

test("administrator can log in and view the protection single-line diagram", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("管理员密码").fill(process.env.E2E_ADMIN_PASSWORD ?? "admin");
  await page.getByRole("button", { name: /连接本地控制面/ }).click();
  await expect(page.getByRole("heading", { name: "预算保护单线图" })).toBeVisible();
  await expect(page.locator(".mobile-circuit:visible, .single-line:visible").getByText("GUARD API", { exact: true })).toBeVisible();
});

test("wallet configuration keeps automation dry-run by default", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("管理员密码").fill(process.env.E2E_ADMIN_PASSWORD ?? "admin");
  await page.getByRole("button", { name: /连接本地控制面/ }).click();
  await page.goto("/wallets");
  await page.getByRole("button", { name: /添加钱包/ }).click();
  await expect(page.getByText("新钱包始终从 Dry-run 开始。")).toBeVisible();
});

test("language switch covers login and authenticated UI and persists", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Enter the console" })).toBeVisible();
  await page.getByLabel("Administrator password").fill(process.env.E2E_ADMIN_PASSWORD ?? "admin");
  await page.getByRole("button", { name: /Connect local control plane/ }).click();
  await expect(page.getByRole("heading", { name: "Budget Protection Single-Line" })).toBeVisible();
  await expect(page.getByRole("button", { name: "EN", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Budget Protection Single-Line" })).toBeVisible();
});

test("project guide explains setup, operations, safety, and Guard API in both languages", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("管理员密码").fill(process.env.E2E_ADMIN_PASSWORD ?? "admin");
  await page.getByRole("button", { name: /连接本地控制面/ }).click();
  await page.goto("/guide");
  await expect(page.getByRole("heading", { name: "项目介绍与操作指南" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "快速开始" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "让存储应用在创建新任务前检查预算状态" })).toBeVisible();
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Project Guide" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Safety boundaries" })).toBeVisible();
});
