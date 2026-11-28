/**
 * Datos de demostración deterministas: tres semanas de ventas y gastos, y tres
 * fiados (uno vencido, uno que vence hoy y uno que vence en unos días) para que
 * el resumen, el simulador y los recordatorios tengan algo que mostrar.
 * El primer cliente de la configuración queda sin deuda: es el del "momento wow".
 */
import type { ConfigNegocio } from "./config";
import { crearEstado, redondear, registrar } from "./libreta";
import { conceptoItems } from "./parser";
import { sumarDias } from "./texto/fechas";
import type { Estado, Item } from "./tipos";

/** Generador pseudoaleatorio con semilla (mulberry32). */
function aleatorio(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function semillaDe(texto: string): number {
  let h = 2166136261;
  for (const ch of texto) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function crearEstadoDemo(cfg: ConfigNegocio, hoy: string): Estado {
  const r = aleatorio(semillaDe(cfg.slug));
  let e = crearEstado(cfg);
  const item = (idx: number, cantidad: number): Item => {
    const p = cfg.productos[idx % cfg.productos.length];
    return { productoId: p.id, nombre: p.nombre, cantidad, importe: redondear(cfg, cantidad * p.precio) };
  };
  const concepto = (items: Item[]) => conceptoItems(items, cfg);
  let ventasSemana = 0;
  let ventasTotales = 0;

  for (let d = 20; d >= 0; d--) {
    const fecha = sumarDias(hoy, -d);
    const n = d === 0 ? 2 : 3 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const p = cfg.productos[Math.floor(r() * cfg.productos.length)];
      const cantidad = p.unidad === "kg" ? Math.round((0.5 + r() * 2) * 2) / 2 : 1 + Math.floor(r() * 3);
      const items = [item(cfg.productos.indexOf(p), cantidad)];
      const importe = items[0].importe;
      ventasSemana += importe;
      ventasTotales += importe;
      e = registrar(e, cfg, { tipo: "venta", importe, items, fecha, concepto: concepto(items) }, { ahora: 0 }).estado;
    }
    if (d % 7 === 1) {
      e = registrar(e, cfg, { tipo: "gasto", importe: redondear(cfg, ventasSemana * 0.35), categoriaId: "mercaderia", fecha, concepto: "Reposición al proveedor" }, { ahora: 0 }).estado;
      ventasSemana = 0;
    }
    // Servicios proporcionales a lo que vende el negocio, para que las cifras sean creíbles en cualquier moneda.
    const promedioDiario = ventasTotales / (21 - d);
    if (d === 12) e = registrar(e, cfg, { tipo: "gasto", importe: redondear(cfg, promedioDiario * 1.5), categoriaId: "servicios", fecha, concepto: "Luz" }, { ahora: 0 }).estado;
    if (d === 4) e = registrar(e, cfg, { tipo: "gasto", importe: redondear(cfg, promedioDiario * 0.6), categoriaId: "servicios", fecha, concepto: "Internet" }, { ahora: 0 }).estado;
    if (d === 2) e = registrar(e, cfg, { tipo: "gasto", importe: redondear(cfg, promedioDiario * 1.5), categoriaId: "alquiler", fecha, concepto: "Alquiler" }, { ahora: 0 }).estado;
  }

  const [, c2, c3] = cfg.clientes;
  const fiar = (cli: typeof c2, idx: number, cant: number, haceDias: number, venceEn: number) => {
    const items = [item(idx, cant)];
    e = registrar(e, cfg, { tipo: "fiado", cliente: { id: cli.id, nombre: cli.nombre }, importe: items[0].importe, items, fecha: sumarDias(hoy, -haceDias), vence: sumarDias(hoy, venceEn), concepto: concepto(items) }, { ahora: 0 }).estado;
  };
  fiar(c2, 1, 2, 9, -2); // vencido hace 2 días
  fiar(c3, 2, 3, 6, 0); // vence hoy
  fiar(c2, 3, 1, 1, 4); // vence en 4 días
  return e;
}
