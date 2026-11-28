import { describe, expect, it } from "vitest";
import { almacenRosa as ar, barElPuerto as es } from "@/libreta/config";
import { caja, crearEstado, deshacerUltimo, deudores, formatoDinero, gastosPorCategoria, registrar, saldoCliente } from "@/libreta/libreta";
import { interpretar } from "@/libreta/parser";
import type { Estado, Interpretacion } from "@/libreta/tipos";

const HOY = "2026-11-28";
type Registrable = Extract<Interpretacion, { tipo: "venta" | "gasto" | "fiado" | "cobro" }>;
function anotar(e: Estado, frase: string, cfg = ar): Estado {
  const i = interpretar(frase, cfg, HOY, e.clientes);
  if (!["venta", "gasto", "fiado", "cobro"].includes(i.tipo)) throw new Error(`No registrable: ${frase} → ${i.tipo}`);
  return registrar(e, cfg, i as Registrable, { ahora: 0 }).estado;
}

describe("libreta", () => {
  it("caja = ventas + cobros − gastos; el fiado no entra en caja hasta cobrarse", () => {
    let e = crearEstado(ar);
    e = anotar(e, "vendí tres kilos de carne"); // 29.400
    e = anotar(e, "pagué la luz, quince lucas"); // 15.000
    e = anotar(e, "le fié dos kilos de carne a doña Marta, me paga el viernes"); // 19.600
    expect(caja(e, ar, HOY, HOY)).toMatchObject({ ventas: 29400, gastos: 15000, cobros: 0, fiadoNuevo: 19600, neto: 14400 });
    e = anotar(e, "doña Marta me pagó la mitad");
    expect(caja(e, ar, HOY, HOY)).toMatchObject({ cobros: 9800, neto: 24200 });
    expect(saldoCliente(e, "marta")).toBe(9800);
  });

  it("no muta el estado recibido", () => {
    const e = crearEstado(ar);
    const copia = structuredClone(e);
    anotar(e, "vendí tres kilos de carne");
    expect(e).toEqual(copia);
  });

  it("un cobro se descuenta del fiado más antiguo y avisa del sobrante", () => {
    let e = crearEstado(ar);
    e = registrar(e, ar, { tipo: "fiado", cliente: { id: "carlos", nombre: "Carlos" }, importe: 1000, items: [], fecha: "2026-11-20", vence: null, concepto: "Fiado" }).estado;
    e = registrar(e, ar, { tipo: "fiado", cliente: { id: "carlos", nombre: "Carlos" }, importe: 3000, items: [], fecha: "2026-11-25", vence: null, concepto: "Fiado" }).estado;
    const r = registrar(e, ar, { tipo: "cobro", cliente: { id: "carlos", nombre: "Carlos" }, importe: 1500, fecha: HOY });
    expect(r.estado.fiados.map((f) => f.pagado)).toEqual([1000, 500]);
    expect(r.efecto).toMatchObject({ tipo: "cobro", saldo: 2500, sobrante: 0 });
    const r2 = registrar(r.estado, ar, { tipo: "cobro", cliente: { id: "carlos", nombre: "Carlos" }, importe: 3000, fecha: HOY });
    expect(r2.efecto).toMatchObject({ saldo: 0, sobrante: 500 });
  });

  it("no acepta cobrar a quien no debe ni importes inválidos", () => {
    const e = crearEstado(ar);
    expect(() => registrar(e, ar, { tipo: "cobro", cliente: { id: "marta", nombre: "Marta" }, importe: "todo", fecha: HOY })).toThrow(/no tiene nada pendiente/);
    expect(() => registrar(e, ar, { tipo: "venta", importe: -5, items: [], fecha: HOY, concepto: "x" })).toThrow(/mayor que cero/);
    expect(() => registrar(e, ar, { tipo: "gasto", importe: Number.NaN, categoriaId: "otros", fecha: HOY, concepto: "x" })).toThrow();
  });

  it("crea clientes nuevos una sola vez y los reconoce después", () => {
    let e = crearEstado(ar);
    e = anotar(e, "le fié a elena dos leches");
    e = anotar(e, "le fié a Elena un pan");
    expect(e.clientes.filter((c) => c.nombre === "Elena")).toHaveLength(1);
    e = anotar(e, "Elena me pagó");
    expect(deudores(e, HOY)).toHaveLength(0);
  });

  it("deshacer revierte ventas, fiados y cobros", () => {
    let e = crearEstado(ar);
    e = anotar(e, "le fié dos kilos de carne a doña Marta");
    e = anotar(e, "doña Marta me pagó 5000");
    e = deshacerUltimo(e).estado;
    expect(saldoCliente(e, "marta")).toBe(19600);
    e = deshacerUltimo(e).estado;
    expect(e.fiados).toHaveLength(0);
    expect(() => deshacerUltimo(e)).toThrow(/nada que deshacer/);
  });

  it("no deja deshacer un fiado que ya tiene pagos", () => {
    let e = crearEstado(ar);
    e = anotar(e, "le fié dos kilos de carne a doña Marta");
    e = anotar(e, "doña Marta me pagó 5000");
    e = anotar(e, "vendí un pan");
    e = deshacerUltimo(e).estado; // la venta
    e = deshacerUltimo(e).estado; // el cobro
    expect(() => deshacerUltimo(registrar(e, ar, { tipo: "cobro", cliente: { id: "marta", nombre: "Marta" }, importe: 100, fecha: HOY }).estado)).not.toThrow();
  });

  it("gastos por categoría y deudores ordenados", () => {
    let e = crearEstado(ar);
    e = anotar(e, "pagué la luz, quince lucas");
    e = anotar(e, "pagué el internet, 9 mil");
    e = anotar(e, "compré mercadería por 80 mil");
    expect(gastosPorCategoria(e, ar, HOY, HOY)).toEqual([
      { id: "mercaderia", nombre: "Mercadería e insumos", total: 80000 },
      { id: "servicios", nombre: "Luz, agua e internet", total: 24000 },
    ]);
    e = anotar(e, "le fié un pan a don Carlos, me paga el 20");
    e = anotar(e, "le fié dos kilos de carne a doña Marta, me paga el lunes");
    expect(deudores(e, HOY).map((d) => [d.cliente.id, d.saldo, d.vence])).toEqual([
      ["marta", 19600, "2026-11-30"],
      ["carlos", 2600, "2026-12-20"],
    ]);
  });

  it("redondea según la moneda y formatea en la del negocio", () => {
    let e = crearEstado(es);
    e = anotar(e, "vendí tres cañas", es);
    expect(caja(e, es, HOY, HOY).ventas).toBe(6.6);
    expect(formatoDinero(es, 6.6)).toMatch(/6,60\s?€/);
    expect(formatoDinero(ar, 19600)).toMatch(/19\.600/);
  });
});
