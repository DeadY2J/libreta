import { defineConfig } from "@playwright/test";

// Test de humo de la interfaz: arranca la app ya compilada en modo demo (sin claves).
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: { baseURL: "http://localhost:3200", trace: "off" },
  webServer: { command: "npx next start -p 3200", url: "http://localhost:3200", reuseExistingServer: !process.env.CI, timeout: 60_000 },
});
