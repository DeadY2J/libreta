import { describe, expect, it } from "vitest";
import { responder } from "@/libreta/asistente";
import { negocioPorSlug } from "@/libreta/config";
import { saldoCliente } from "@/libreta/libreta";
import { buscarModismos } from "@/libreta/neutro";
import { DURACION_PRESENTACION, NEGOCIO_PRESENTACION, PASOS, pagoDePresentacion } from "@/libreta/presentacion";
import { crearEstadoDemo } from "@/libreta/semilla";

const HOY = "2026-11-28";
const cfg = negocioPorSlug(NEGOCIO_PRESENTACION)!;

describe("modo presentación", () => {
  it("cabe en 60 s, va en orden y empieza en el segundo 0", () => {
    expect(PASOS[0].segundo).toBe(0);
    PASOS.forEach((p, i) => i > 0 && expect(p.segundo).toBeGreaterThan(PASOS[i - 1].segundo));
    expect(PASOS.at(-1)!.segundo).toBeLessThan(DURACION_PRESENTACION);
  });

  it("los rótulos están en español neutro", () => {
    for (const p of PASOS) expect(buscarModismos(p.rotulo), p.rotulo).toEqual([]);
  });

  it("las frases dictadas se entienden con el motor real: un fiado y una simulación", () => {
    let estado = crearEstadoDemo(cfg, HOY);
    const tipos = PASOS.flatMap((p) => (p.accion.tipo === "dictar" ? [p.accion.frase] : [])).map((frase) => {
      const r = responder(estado, cfg, frase, HOY);
      estado = r.estado;
      return r.interpretacion.tipo;
    });
    expect(tipos).toEqual(["fiado", "simulacion"]);
  });

  it("el pago de prueba salda la deuda del cliente una sola vez", () => {
    const estado = crearEstadoDemo(cfg, HOY);
    expect(saldoCliente(estado, "carlos")).toBeGreaterThan(0);
    const r = pagoDePresentacion(estado, cfg, "carlos", HOY)!;
    expect(saldoCliente(r.estado, "carlos")).toBe(0);
    expect(r.aviso).toContain("Carlos");
    expect(pagoDePresentacion(r.estado, cfg, "carlos", HOY)).toBeNull();
  });
});
