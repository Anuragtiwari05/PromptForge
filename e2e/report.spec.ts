import { expect, test } from "./fixtures";

test("the quality report is hidden when no eval run has been saved", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByLabel("Your idea")).toBeVisible();

  // No finished run in the database: no section, no heading, no placeholder numbers.
  await expect(page.getByTestId("quality-report")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "How PromptForge is tested" }),
  ).toHaveCount(0);
});
