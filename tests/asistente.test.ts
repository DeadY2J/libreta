import { describe, expect, it } from "vitest";
import { negocios, almacenRosa as ar, esteticaLupita as mx } from "@/libreta/config";
import { responder } from "@/libreta/asistente";
import { crearEstado, deudores, saldoCliente } from "@/libreta/libreta";
import { buscarModismos } from "@/libreta/neutro";
import { resumenSemanal } from "@/libreta/resumen";
import { recordatoriosDeHoy } from "@/libreta/recordatorios";
import { crearEstadoDemo } from "@/libreta/semilla";
import { simular } from "@/libreta/simulador";

const HOY = "2026-11-28";

// Frases con modismos: el dueño puede hablar así, Libreta nunca responde así.
const FRASES = [
  "hola",
  "che, vendí dos kilos de carne y una yerba",
  "pagué la luz, quince lucas",
  "le fié dos kilos de carne a doña Marta, me paga el viernes",
  "Paty me quedó a deber un peinado, me paga la otra semana",
  "apúntale a Manolo dos cañas y un pulpo, me lo paga mañana",
  "doña Marta me pagó la mitad",
  "¿quién me debe?",
  "¿cuánto me debe Marta?",
  "¿cuánto hice hoy?",
  "¿cuánto vendí esta semana?",
  "¿en qué gasté esta semana?",
  "resumen",
  "¿y si subo el café un 10 %?",
  "¿y si subo la carne un 15%?",
  "¿y si pongo el corte a 300?",
  "borra lo último",
  "vendí bastante",
  "le fié a alguien",
  "Rocío me pagó",
  "mirá vos, qué día, güey",
  "le fié 2 kilos de carne a Marta, me paga el viernes",
  "vendí tres panes y le fié uno a Marta",
];

describe("asistente", () => {
  it("todas las respuestas están en español neutro, en los tres negocios", () => {
    for (const cfg of negocios) {
      let e = crearEstadoDemo(cfg, HOY);
      for (const frase of FRASES) {
        const r = responder(e, cfg, frase, HOY, { ahora: 0 });
        expect(buscarModismos(r.texto), `${cfg.slug} · «${frase}» → ${r.texto}`).toEqual([]);
        expect(r.texto.length).toBeGreaterThan(5);
        e = r.estado;
      }
      const textos = [resumenSemanal(e, cfg, HOY).texto, resumenSemanal(e, cfg, HOY).audio, ...recordatoriosDeHoy(e, cfg, HOY).map((x) => x.mensaje), ...cfg.ejemplos];
      for (const p of cfg.productos) textos.push(simular(e, cfg, HOY, p.id, 10).texto, simular(e, cfg, HOY, p.id, -20).texto, simular(e, cfg, HOY, p.id, -95).texto);
      for (const t of textos) expect(buscarModismos(t), t).toEqual([]);
    }
  });

  it("el flujo del vídeo: fiar por voz, consultar, cobrar", () => {
    let e = crearEstadoDemo(ar, HOY);
    let r = responder(e, ar, "le fié dos kilos de carne a doña Marta, me paga el viernes", HOY);
    expect(r.cambio).toBe(true);
    expect(r.texto).toContain("Marta Giménez");
    expect(r.texto).toContain("viernes 4 de diciembre");
    expect(r.destacado).toBeDefined();
    e = r.estado;
    expect(saldoCliente(e, "marta")).toBe(19600);
    r = responder(e, ar, "¿quién me debe?", HOY);
    expect(r.cambio).toBe(false);
    expect(r.texto).toContain("Marta Giménez");
    r = responder(e, ar, "Marta me pagó", HOY);
    expect(r.texto).toContain("Ya no debe nada");
  });

  it("no anota nada dudoso y explica qué falta", () => {
    const e = crearEstado(mx);
    const r = responder(e, mx, "le fié a alguien", HOY);
    expect(r.cambio).toBe(false);
    expect(r.estado).toBe(e);
    expect(r.texto).toMatch(/¿A quién/);
    expect(responder(e, mx, "Rocío me pagó", HOY).texto).toMatch(/no tiene nada pendiente/);
    expect(responder(e, mx, "blablá", HOY).texto).toMatch(/No te entendí/);
  });

  it("acepta una interpretación externa (la del LLM) en lugar del parser", () => {
    const e = crearEstado(ar);
    const r = responder(e, ar, "cualquier cosa", HOY, { interpretacion: { tipo: "venta", importe: 500, items: [], fecha: HOY, concepto: "Venta" } });
    expect(r.cambio).toBe(true);
    expect(r.estado.movimientos).toHaveLength(1);
  });
});

describe("datos demo", () => {
  it("son deterministas y dejan recordatorios para hoy", () => {
    for (const cfg of negocios) {
      const a = crearEstadoDemo(cfg, HOY);
      expect(crearEstadoDemo(cfg, HOY)).toEqual(a);
      expect(a.movimientos.filter((m) => m.tipo === "venta").length).toBeGreaterThan(50);
      expect(deudores(a, HOY).map((d) => d.cliente.id)).not.toContain(cfg.clientes[0].id);
      expect(recordatoriosDeHoy(a, cfg, HOY).length).toBe(2);
    }
  });
});

describe("resumen semanal", () => {
  it("suma la semana, compara con la anterior y tiene versión para audio", () => {
    const e = crearEstadoDemo(ar, HOY);
    const r = resumenSemanal(e, ar, HOY);
    expect(r.desde).toBe("2026-11-22");
    expect(r.actual.neto).toBe(r.actual.ventas + r.actual.cobros - r.actual.gastos);
    expect(r.variacionVentasPct).not.toBeNull();
    expect(r.texto).toContain("Resumen de la semana");
    expect(r.audio).toMatch(/^Hola, Rosa\./);
    expect(r.audio).not.toMatch(/[*$€📒💡]/u);
    expect(r.vencidos).toBe(2);
  });
});

describe("simulador de precios", () => {
  it("calcula ingreso, margen y punto de equilibrio con IVA incluido", () => {
    let e = crearEstado(ar);
    for (let k = 0; k < 10; k++) e = responder(e, ar, "vendí un kilo de carne", HOY).estado;
    const s = simular(e, ar, HOY, "carne", 10, -0.7);
    // precio 9.800 con IVA 21 % → neto 8.099,17; costo 6.400 → margen 1.699,17 por kg
    expect(s.unidades).toBe(10);
    expect(s.precioNuevo).toBe(10780);
    expect(s.unidadesNuevas).toBe(9.3);
    expect(s.margen).toBe(Math.round(10 * (9800 / 1.21 - 6400)));
    expect(s.margenNuevo).toBe(Math.round(9.3 * (10780 / 1.21 - 6400)));
    // margen nuevo por kg 2.509,09 → puedes perder hasta 1 − 1.699,17/2.509,09 ≈ 32,3 % de las ventas
    expect(s.equilibrioPct).toBeCloseTo(32.28, 1);
    expect(s.texto).toContain("Dato firme");
  });

  it("avisa si no hay datos o si el precio queda por debajo del costo", () => {
    const e = crearEstado(ar);
    expect(simular(e, ar, HOY, "carne", 10).sinDatos).toBe(true);
    let e2 = e;
    for (let k = 0; k < 3; k++) e2 = responder(e2, ar, "vendí un kilo de carne", HOY).estado;
    expect(simular(e2, ar, HOY, "carne", -50).texto).toMatch(/por debajo del costo/);
  });
});
