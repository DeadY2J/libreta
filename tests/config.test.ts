import { describe, expect, it } from "vitest";
import { metodoCobro, negocioPorSlug, negocios } from "@/libreta/config";
import { buscarModismos, esNeutro } from "@/libreta/neutro";

describe("configuración de negocios", () => {
  it("incluye los tres negocios demo con moneda e impuesto propios", () => {
    expect(negocios.map((n) => [n.pais, n.moneda])).toEqual([
      ["AR", "ARS"],
      ["MX", "MXN"],
      ["ES", "EUR"],
    ]);
    for (const n of negocios) {
      expect(n.impuesto.porcentaje).toBeGreaterThan(0);
      expect(negocioPorSlug(n.slug)).toBe(n);
    }
  });

  it("cada negocio tiene un método de cobro remoto para los recordatorios", () => {
    expect(negocios.map((n) => metodoCobro(n)?.id)).toEqual(["mercadopago", "spei", "bizum"]);
  });

  it("los ids son únicos y los precios superan al costo", () => {
    for (const n of negocios) {
      const ids = n.productos.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const p of n.productos) expect(p.precio).toBeGreaterThan(p.costo);
      expect(n.categoriasGasto.some((c) => c.id === "otros")).toBe(true);
    }
  });

  it("los nombres visibles de la configuración están en neutro", () => {
    for (const n of negocios) {
      const textos = [n.nombre, n.rubro, ...n.productos.map((p) => p.nombre), ...n.categoriasGasto.map((c) => c.nombre), ...n.metodosPago.map((m) => m.nombre)];
      for (const t of textos) expect(buscarModismos(t), t).toEqual([]);
    }
  });
});

describe("detector de español neutro", () => {
  it("detecta voseo y modismos, también con tildes", () => {
    expect(esNeutro("Mirá, che, me debés diez lucas")).toBe(false);
    expect(buscarModismos("Mirá esto")).toHaveLength(1);
    expect(buscarModismos("Pasame la guita, güey")).toHaveLength(2);
    expect(esNeutro("¿Tienes la seña del turno?")).toBe(false);
  });

  it("acepta español neutro con tuteo", () => {
    expect(esNeutro("Hola, Marta. Cuando puedas, aquí tienes el enlace para pagar. ¡Gracias!")).toBe(true);
    expect(esNeutro("Revisa tu cita y tu anticipo")).toBe(true);
    expect(esNeutro("Precio de referencia")).toBe(true); // "re" dentro de palabra no cuenta
  });
});
