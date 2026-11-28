import { expect, test, type Page } from "@playwright/test";

/** Recoge errores de consola (incluidas violaciones de la CSP) y errores de la página. */
function vigilarErrores(page: Page) {
  const errores: string[] = [];
  page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
  page.on("pageerror", (e) => errores.push(e.message));
  return errores;
}

test("la portada abre la libreta sin errores ni desbordamiento en móvil", async ({ page }) => {
  const errores = vigilarErrores(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Libreta", level: 1 })).toBeVisible();
  await expect(page.getByText("Te deben")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errores).toEqual([]);
});

test("anotar un fiado escrito sube lo que te deben", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Almacén/ }).click();
  await page.getByRole("button", { name: "Reiniciar demo" }).click();
  const deben = page.locator("dt:text-is('Te deben') + dd");
  const antes = await deben.innerText();
  await page.getByLabel("Escribe lo que pasó en el negocio").fill("le fié dos kilos de carne a doña Marta, me paga el viernes");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Anotado en la libreta/)).toBeVisible();
  await expect(deben).not.toHaveText(antes);
  await expect(page.getByRole("tab", { name: "Fiados y cobros" })).toHaveAttribute("aria-selected", "true");
});

test("el modo presentación arranca el guion y se puede detener", async ({ page }) => {
  const errores = vigilarErrores(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Modo presentación/ }).click();
  const panel = page.getByRole("complementary", { name: "Modo presentación" });
  await expect(panel).toContainText("¿Cuánto te deben tus clientes?");
  await expect(panel).toContainText("Le hablas como a un socio.", { timeout: 8_000 });
  await expect(page.getByRole("img", { name: /Onda de tu voz/ })).toBeVisible();
  await panel.getByRole("button", { name: "Detener" }).click();
  await expect(panel).toBeHidden();
  expect(errores).toEqual([]);
});

test("la página de pago de prueba dice que es de prueba", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Almacén/ }).click();
  await page.getByRole("tab", { name: "Fiados y cobros" }).click();
  const enlace = page.getByRole("link", { name: "enlace de pago (prueba)" }).first();
  const href = await enlace.getAttribute("href");
  await page.goto(href!);
  await expect(page.getByText(/Pago de prueba/i).first()).toBeVisible();
});
