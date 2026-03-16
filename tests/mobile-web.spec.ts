import { expect, test } from "@playwright/test";

test("client mobile flow covers auth, create, orders and profile", async ({ page }) => {
  await page.goto("/");

  await page.getByTestId("auth-submit-client").click();
  await expect(page.getByTestId("client-tab-create")).toBeVisible();
  await expect(page.getByText("Какая услуга или товар вам нужен?")).toBeVisible();

  await page.getByTestId("client-create-order").click();
  await expect(page.getByText(/Новая заявка создана\./)).toBeVisible();

  await page.getByTestId("client-tab-orders").click();
  await expect(page.getByText("Активные заказы")).toBeVisible();

  await page.getByTestId("client-tab-chat").click();
  await expect(page.getByText("Чат по заказу")).toBeVisible();

  await page.getByTestId("client-tab-profile").click();
  await expect(page.getByText("Мария Белова")).toBeVisible();
});

test("specialist mobile flow covers auth, intake, work, calls and profile", async ({ page }) => {
  await page.goto("/");

  await page.getByTestId("auth-role-specialist").click();
  await page.getByTestId("auth-submit-specialist").click();

  await expect(page.getByText("Лента заявок без раскрытия телефона")).toBeVisible();
  await page.getByTestId("specialist-intake-accept-lead-310").click();

  await expect(page.getByTestId("specialist-start-order")).toBeVisible();
  await page.getByTestId("specialist-start-order").click();
  await expect(page.getByText("Заказ переведён в статус «В работе».")).toBeVisible();

  await page.getByTestId("specialist-call-order").click();
  await expect(
    page.getByText("Звонок в демо не совершается, но в боевой версии идёт через IP-телефонию."),
  ).toBeVisible();

  await page.getByTestId("specialist-complete-order").click();
  await expect(page.getByText("Заказ завершён. Акт и гарантийный талон доступны клиенту и специалисту.")).toBeVisible();

  await page.getByTestId("specialist-tab-calls").click();
  await expect(page.getByText("Голосовые обращения и эскалации")).toBeVisible();

  await page.getByTestId("specialist-tab-profile").click();
  await expect(page.getByText("Профиль специалиста")).toBeVisible();
});
