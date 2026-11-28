import { describe, expect, it } from "vitest";
import { negocios, almacenRosa as ar } from "@/libreta/config";
import { crearEstado, registrar } from "@/libreta/libreta";
import { ParametrosPago, enlaceCobro } from "@/libreta/pagos";
import { marcarEnviado, proximosVencimientos, recordatoriosDeHoy } from "@/libreta/recordatorios";
import { buscarModismos } from "@/libreta/neutro";
import { sumarDias } from "@/libreta/texto/fechas";
import type { Estado } from "@/libreta/tipos";

const HOY = "2026-11-28";
const fiar = (e: Estado, clienteId: string, importe: number, vence: string | null, cfg = ar, fecha = "2026-11-20") => {
  const c = e.clientes.find((x) => x.id === clienteId)!;
  return registrar(e, cfg, { tipo: "fiado", cliente: { id: c.id, nombre: c.nombre }, importe, items: [], fecha, vence, concepto: "2 kg de carne picada" }).estado;
};

describe("recordatorios de cobro uno a uno", () => {
  it("aparecen el día acordado o después, nunca antes ni sin fecha", () => {
    let e = crearEstado(ar);
    e = fiar(e, "marta", 19600, HOY);
    e = fiar(e, "carlos", 5000, "2026-11-25");
    e = fiar(e, "julian", 3000, "2026-12-01");
    e = fiar(e, "julian", 1000, null);
    const r = recordatoriosDeHoy(e, ar, HOY);
    expect(r.map((x) => [x.cliente.id, x.total, x.diasVencido])).toEqual([
      ["carlos", 5000, 3],
      ["marta", 19600, 0],
    ]);
    expect(proximosVencimientos(e, HOY).map((d) => d.cliente.id)).toEqual(["julian"]);
  });

  it("un solo mensaje por persona con todo lo que debe", () => {
    let e = crearEstado(ar);
    e = fiar(e, "marta", 1000, "2026-11-25");
    e = fiar(e, "marta", 2000, HOY);
    e = fiar(e, "marta", 500, "2026-12-10");
    const r = recordatoriosDeHoy(e, ar, HOY);
    expect(r).toHaveLength(1);
    expect(r[0].total).toBe(3500);
    expect(r[0].vence).toBe("2026-11-25");
  });

  it("marcar enviado registra uno solo y no se repite hasta pasados los días configurados", () => {
    let e = crearEstado(ar);
    e = fiar(e, "marta", 1000, HOY);
    e = fiar(e, "carlos", 1000, HOY);
    e = marcarEnviado(e, ar, "marta", HOY);
    expect(e.recordatorios).toHaveLength(1);
    expect(recordatoriosDeHoy(e, ar, HOY).map((r) => r.cliente.id)).toEqual(["carlos"]);
    expect(() => marcarEnviado(e, ar, "marta", HOY)).toThrow(/no hay recordatorio/);
    const dias = ar.recordatorios.diasEntreRecordatorios;
    expect(recordatoriosDeHoy(e, ar, sumarDias(HOY, dias - 1)).some((r) => r.cliente.id === "marta")).toBe(false);
    expect(recordatoriosDeHoy(e, ar, sumarDias(HOY, dias)).some((r) => r.cliente.id === "marta")).toBe(true);
  });

  it("respeta el tope diario", () => {
    let e = crearEstado(ar);
    for (let k = 0; k < ar.recordatorios.maxPorDia + 5; k++) {
      e = registrar(e, ar, { tipo: "fiado", cliente: { nombre: `Vecino ${String.fromCharCode(65 + k)}` }, importe: 100 + k, items: [], fecha: "2026-11-20", vence: HOY, concepto: "Fiado" }).estado;
    }
    expect(recordatoriosDeHoy(e, ar, HOY)).toHaveLength(ar.recordatorios.maxPorDia);
  });

  it("el mensaje es amable, en neutro, con el enlace del método del país", () => {
    for (const cfg of negocios) {
      let e = crearEstado(cfg);
      e = fiar(e, cfg.clientes[0].id, 100, HOY, cfg);
      e = fiar(e, cfg.clientes[1].id, 100, "2026-11-20", cfg);
      for (const r of recordatoriosDeHoy(e, cfg, HOY, "https://libreta.example")) {
        expect(buscarModismos(r.mensaje), r.mensaje).toEqual([]);
        expect(r.mensaje).toContain(`https://libreta.example/pago/prueba?n=${cfg.slug}`);
        expect(r.mensaje).toMatch(/^Hola, /);
        expect(r.enlace?.simulado).toBe(true);
      }
    }
    const [r] = recordatoriosDeHoy(fiar(crearEstado(negocios[2]), "manolo", 18.4, HOY, negocios[2]), negocios[2], HOY);
    expect(r.enlace?.metodo).toBe("bizum");
    expect(r.mensaje).toContain("Bizum");
  });

  it("los parámetros del enlace de pago se validan", () => {
    const enlace = enlaceCobro(ar, ar.metodosPago[0], { importe: 1000, clienteId: "marta", referencia: "rec-marta-2026-11-28" });
    const q = Object.fromEntries(new URL(`https://x${enlace.url}`).searchParams);
    expect(ParametrosPago.safeParse(q).success).toBe(true);
    expect(ParametrosPago.safeParse({ ...q, i: "-5" }).success).toBe(false);
    expect(ParametrosPago.safeParse({ ...q, c: "<script>" }).success).toBe(false);
    expect(ParametrosPago.safeParse({ ...q, m: "paypal" }).success).toBe(false);
  });
});
