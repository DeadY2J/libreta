import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import "./globals.css";

// Fuentes OFL alojadas en el proyecto (sin Google Fonts, compatible con la CSP).
// Lexend, pensada para leer con facilidad a cualquier edad; Kalam para lo que se "escribe a mano" en la libreta.
const texto = localFont({
  src: [
    { path: "./fuentes/lexend-latin-400-normal.woff2", weight: "400" },
    { path: "./fuentes/lexend-latin-600-normal.woff2", weight: "600" },
  ],
  variable: "--font-texto",
  display: "swap",
});
const mano = localFont({
  src: [
    { path: "./fuentes/kalam-latin-400-normal.woff2", weight: "400" },
    { path: "./fuentes/kalam-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-kalam",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Libreta · tu socio contable por notas de voz",
  description: "Dile a Libreta lo que vendiste, gastaste o fiaste y lleva la caja, los fiados y los recordatorios de cobro por ti.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#e8eee9" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render dinámico: la CSP lleva un nonce nuevo en cada petición (ver src/proxy.ts).
  await connection();
  return (
    <html lang="es" className={`${texto.variable} ${mano.variable}`}>
      <body>{children}</body>
    </html>
  );
}
