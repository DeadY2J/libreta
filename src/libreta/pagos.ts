/**
 * Enlaces de cobro según el método de cada país. En la demo TODOS son simulados:
 * apuntan a la página /pago/prueba de esta misma app, que dice claramente que es
 * de prueba y no imita el aspecto de ninguna marca.
 *
 * Para producción, cada método se sustituye por su integración real
 * (preferencia de Mercado Pago, QR Pix, enlace Nequi, CLABE + referencia SPEI,
 * solicitud de Bizum) detrás de esta misma función, con webhooks firmados.
 */
import { z } from "zod";
import type { ConfigNegocio, MetodoPago, MetodoPagoId } from "./config";
import { formatoDinero } from "./libreta";

export type EnlaceCobro = {
  metodo: MetodoPagoId;
  nombreMetodo: string;
  /** Ruta relativa a la app (en la demo) o URL externa (en producción). */
  url: string;
  /** Instrucción breve para el cliente final, en neutro. */
  instruccion: string;
  simulado: true;
};

const INSTRUCCION: Record<MetodoPagoId, (m: MetodoPago) => string> = {
  mercadopago: () => "Puedes pagar con el enlace",
  pix: () => "Puedes pagar con el código Pix del enlace",
  nequi: () => "Puedes pagar desde Nequi con el enlace",
  spei: (m) => `Puedes pagar por transferencia SPEI${m.dato ? ` (${m.dato})` : ""} o desde el enlace`,
  bizum: (m) => `Puedes enviarlo por Bizum${m.dato ? ` al ${m.dato}` : ""} o desde el enlace`,
  transferencia: (m) => `Puedes pagar por transferencia${m.dato ? ` (${m.dato})` : ""} o desde el enlace`,
  tarjeta: () => "Puedes pagar con tarjeta en el enlace",
  efectivo: () => "Puedes pagarlo en el local cuando pases",
};

export const ParametrosPago = z.object({
  n: z.string().regex(/^[a-z0-9-]{1,40}$/),
  m: z.enum(["mercadopago", "pix", "nequi", "spei", "bizum", "transferencia", "tarjeta", "efectivo"]),
  i: z.coerce.number().positive().max(1_000_000_000),
  c: z.string().regex(/^[a-z0-9_]{1,40}$/),
  r: z.string().regex(/^[a-z0-9-]{1,40}$/),
});
export type ParametrosPago = z.infer<typeof ParametrosPago>;

export function enlaceCobro(cfg: ConfigNegocio, metodo: MetodoPago, datos: { importe: number; clienteId: string; referencia: string }): EnlaceCobro {
  const q = new URLSearchParams({ n: cfg.slug, m: metodo.id, i: String(datos.importe), c: datos.clienteId, r: datos.referencia });
  return {
    metodo: metodo.id,
    nombreMetodo: metodo.nombre,
    url: `/pago/prueba?${q.toString()}`,
    instruccion: INSTRUCCION[metodo.id](metodo),
    simulado: true,
  };
}

export function descripcionPago(cfg: ConfigNegocio, p: ParametrosPago): string {
  const metodo = cfg.metodosPago.find((m) => m.id === p.m);
  return `${formatoDinero(cfg, p.i)} a ${cfg.nombre}${metodo ? ` · ${metodo.nombre}` : ""}`;
}
