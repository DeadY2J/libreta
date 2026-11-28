/**
 * Esquema Zod de `Interpretacion`. Valida todo lo que llega de fuera del parser
 * por reglas (el LLM o el cliente web) antes de tocar la libreta, y lo ajusta a
 * la configuración del negocio: productos y categorías tienen que existir y los
 * importes de los productos se recalculan con el precio de lista.
 */
import { z } from "zod";
import type { ConfigNegocio } from "./config";
import { redondear } from "./libreta";
import type { Interpretacion } from "./tipos";

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const importe = z.number().positive().max(1_000_000_000);
const metodo = z.enum(["mercadopago", "pix", "nequi", "spei", "bizum", "transferencia", "efectivo", "tarjeta"]).optional();
const cliente = z.object({ id: z.string().max(40).optional(), nombre: z.string().trim().min(1).max(60) });
const item = z.object({ productoId: z.string().max(40), cantidad: z.number().positive().max(10_000) });
const concepto = z.string().trim().min(1).max(120);

export const EsquemaInterpretacion = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("venta"), importe: importe.optional(), items: z.array(item).max(20).default([]), fecha, concepto: concepto.default("Venta"), metodo }),
  z.object({ tipo: z.literal("gasto"), importe, categoriaId: z.string().max(40), fecha, concepto: concepto.default("Gasto"), metodo }),
  z.object({ tipo: z.literal("fiado"), cliente, importe: importe.optional(), items: z.array(item).max(20).default([]), fecha, vence: fecha.nullable(), concepto: concepto.default("Fiado") }),
  z.object({ tipo: z.literal("cobro"), cliente, importe: z.union([importe, z.literal("todo"), z.object({ fraccion: z.number().gt(0).lte(1) })]), fecha, metodo }),
  z.object({ tipo: z.literal("consulta"), pregunta: z.enum(["deudores", "deuda_cliente", "caja_hoy", "caja_semana", "gastos", "resumen", "ayuda"]), cliente: cliente.optional() }),
  z.object({ tipo: z.literal("simulacion"), productoId: z.string().max(40), cambioPct: z.number().min(-90).max(300) }),
  z.object({ tipo: z.literal("deshacer") }),
  z.object({ tipo: z.literal("desconocido") }),
]);

/** Valida y ajusta a la configuración. Devuelve null si no es válida para este negocio. */
export function validarInterpretacion(dato: unknown, cfg: ConfigNegocio, hoy: string): Interpretacion | null {
  const r = EsquemaInterpretacion.safeParse(dato);
  if (!r.success) return null;
  const i = r.data;
  // Las fechas de los movimientos no pueden ser futuras ni de hace más de un año.
  const fechaValida = (f: string) => f <= hoy && f >= `${Number(hoy.slice(0, 4)) - 1}${hoy.slice(4)}`;
  const precio = (id: string) => cfg.productos.find((p) => p.id === id);

  if (i.tipo === "venta" || i.tipo === "fiado") {
    if (!fechaValida(i.fecha)) return null;
    if (i.items.some((x) => !precio(x.productoId))) return null;
    const items = i.items.map((x) => {
      const p = precio(x.productoId)!;
      return { productoId: p.id, nombre: p.nombre, cantidad: x.cantidad, importe: redondear(cfg, x.cantidad * p.precio) };
    });
    const total = i.importe ?? items.reduce((a, x) => a + x.importe, 0);
    if (!(total > 0)) return null;
    if (i.tipo === "venta") return { tipo: "venta", importe: redondear(cfg, total), items, fecha: i.fecha, concepto: i.concepto, metodo: i.metodo };
    if (i.vence !== null && i.vence < hoy) return null;
    return { tipo: "fiado", cliente: i.cliente, importe: redondear(cfg, total), items, fecha: i.fecha, vence: i.vence, concepto: i.concepto };
  }
  if (i.tipo === "gasto") {
    if (!fechaValida(i.fecha)) return null;
    const categoriaId = cfg.categoriasGasto.some((c) => c.id === i.categoriaId) ? i.categoriaId : "otros";
    return { ...i, categoriaId, importe: redondear(cfg, i.importe) };
  }
  if (i.tipo === "cobro") return fechaValida(i.fecha) ? i : null;
  if (i.tipo === "simulacion") return precio(i.productoId) ? i : null;
  return i;
}
