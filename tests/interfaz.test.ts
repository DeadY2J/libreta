import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/interpretar/route";
import { almacenRosa as ar } from "@/libreta/config";
import { validarInterpretacion } from "@/libreta/esquema";
import { buscarModismos } from "@/libreta/neutro";
import { limitar, reiniciarLimites } from "@/libreta/seguridad";

const HOY = "2026-11-28";

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? archivos(p) : /\.(tsx?|ts)$/.test(f) ? [p] : [];
  });
}

describe("textos de la interfaz", () => {
  it("los archivos de la interfaz no contienen voseo ni modismos", () => {
    for (const f of archivos(path.resolve("src/app"))) {
      expect(buscarModismos(readFileSync(f, "utf8")), f).toEqual([]);
    }
  });
});

describe("validación de interpretaciones externas (LLM)", () => {
  it("recalcula importes con el precio de lista y rechaza productos inventados", () => {
    const ok = validarInterpretacion({ tipo: "fiado", cliente: { nombre: "Marta" }, items: [{ productoId: "carne", cantidad: 2 }], fecha: HOY, vence: "2026-12-04" }, ar, HOY);
    expect(ok).toMatchObject({ tipo: "fiado", importe: 19600, items: [{ importe: 19600, nombre: "Carne picada" }] });
    expect(validarInterpretacion({ tipo: "venta", items: [{ productoId: "caviar", cantidad: 1 }], fecha: HOY }, ar, HOY)).toBeNull();
  });

  it("rechaza importes negativos, fechas futuras, vencimientos pasados y tipos desconocidos", () => {
    expect(validarInterpretacion({ tipo: "gasto", importe: -10, categoriaId: "servicios", fecha: HOY }, ar, HOY)).toBeNull();
    expect(validarInterpretacion({ tipo: "venta", importe: 10, fecha: "2027-01-01" }, ar, HOY)).toBeNull();
    expect(validarInterpretacion({ tipo: "fiado", cliente: { nombre: "X" }, importe: 10, fecha: HOY, vence: "2026-01-01" }, ar, HOY)).toBeNull();
    expect(validarInterpretacion({ tipo: "borrar_todo" }, ar, HOY)).toBeNull();
    expect(validarInterpretacion("hola", ar, HOY)).toBeNull();
  });

  it("una categoría inventada cae en «otros»", () => {
    expect(validarInterpretacion({ tipo: "gasto", importe: 10, categoriaId: "fiesta", fecha: HOY }, ar, HOY)).toMatchObject({ categoriaId: "otros" });
  });
});

describe("ruta del intérprete con IA", () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
    reiniciarLimites();
  });

  it("sin clave, informa que no hay IA y no acepta peticiones", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_COMPATIBLE_BASE_URL;
    expect(await (await GET()).json()).toEqual({ disponible: false });
    const r = await POST(new Request("http://x/api/interpretar", { method: "POST", body: JSON.stringify({ negocio: ar.slug, texto: "hola", hoy: HOY, clientes: [] }) }));
    expect(r.status).toBe(404);
  });

  it("con clave, valida la entrada antes de llamar al modelo", async () => {
    process.env.ANTHROPIC_API_KEY = "clave-de-prueba";
    const r = await POST(new Request("http://x/api/interpretar", { method: "POST", body: JSON.stringify({ negocio: "../etc", texto: "", hoy: "ayer", clientes: [] }) }));
    expect(r.status).toBe(400);
    const cuerpo = await r.text();
    expect(cuerpo).not.toContain("clave-de-prueba");
  });

  it("limita las peticiones por IP", () => {
    for (let i = 0; i < 10; i++) expect(limitar("ia:1.2.3.4", 10, 60_000, 1000)).toBe(true);
    expect(limitar("ia:1.2.3.4", 10, 60_000, 1000)).toBe(false);
    expect(limitar("ia:1.2.3.4", 10, 60_000, 70_000)).toBe(true);
  });
});
