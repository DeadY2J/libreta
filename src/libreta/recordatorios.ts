/**
 * Recordatorios de cobro, siempre UNO A UNO:
 *  - Se preparan el día acordado o después, si el fiado sigue pendiente.
 *  - Un recordatorio por persona (suma todo lo que debe), no uno por fiado.
 *  - No se repite a la misma persona hasta pasados `diasEntreRecordatorios`.
 *  - Como mucho `maxPorDia` al día, ordenados por antigüedad.
 *  - Nunca se envían solos: el dueño revisa cada uno y lo envía a mano.
 *    `marcarEnviado` registra uno solo cada vez.
 */
import { metodoCobro, type ConfigNegocio } from "./config";
import { ErrorLibreta, deudores, formatoDinero } from "./libreta";
import { enlaceCobro, type EnlaceCobro } from "./pagos";
import { diasEntre, fechaLarga } from "./texto/fechas";
import type { Cliente, Estado, Fiado } from "./tipos";

export type Recordatorio = {
  cliente: Cliente;
  total: number;
  fiados: Fiado[];
  /** Fecha acordada más antigua de lo pendiente. */
  vence: string;
  diasVencido: number;
  enlace: EnlaceCobro | null;
  mensaje: string;
};

export function ultimoRecordatorio(e: Estado, clienteId: string): string | null {
  const fechas = e.recordatorios.filter((r) => r.clienteId === clienteId).map((r) => r.fecha).sort();
  return fechas.at(-1) ?? null;
}

function nombreDePila(c: Cliente): string {
  return c.nombre.replace(/^(doña|don|señora|señor|sra\.?|sr\.?)\s+/i, "").split(" ")[0];
}

export function mensajeRecordatorio(cfg: ConfigNegocio, cliente: Cliente, total: number, fiados: Fiado[], vence: string, hoy: string, enlace: EnlaceCobro | null, base = ""): string {
  const nombre = nombreDePila(cliente);
  const conceptos = fiados
    .slice(0, 3)
    .map((f) => f.concepto)
    .filter((c) => c && c !== "Fiado")
    .join("; ");
  const detalle = conceptos ? ` (${conceptos})` : "";
  const pago = enlace ? `${enlace.instruccion}: ${base}${enlace.url}` : "Puedes pagarlo en el local cuando pases.";
  const monto = `${formatoDinero(cfg, total)}${detalle}`;
  const recordatorio =
    vence === hoy
      ? `Te escribo para recordarte que hoy es el día que acordamos para el pago de ${monto}.`
      : `Te escribo para recordarte, sin ninguna prisa, que tienes pendiente ${monto} desde el ${fechaLarga(vence)}.`;
  return [
    `Hola, ${nombre}. ¿Cómo estás? Soy ${cfg.dueno}, de ${cfg.nombre}.`,
    recordatorio,
    pago,
    "Si necesitas unos días más, dime y lo anotamos. ¡Gracias por tu confianza!",
  ].join("\n");
}

/** Recordatorios listos para revisar hoy, uno por persona. */
export function recordatoriosDeHoy(e: Estado, cfg: ConfigNegocio, hoy: string, base = ""): Recordatorio[] {
  const metodo = metodoCobro(cfg);
  return deudores(e, hoy)
    .map((d) => {
      const vencidos = d.fiados.filter((f) => f.vence && f.vence <= hoy);
      if (!vencidos.length) return null;
      const ultimo = ultimoRecordatorio(e, d.cliente.id);
      if (ultimo && diasEntre(ultimo, hoy) < cfg.recordatorios.diasEntreRecordatorios) return null;
      const vence = vencidos.map((f) => f.vence!).sort()[0];
      // Se cobra todo lo pendiente de esa persona, también lo que aún no venció: un solo mensaje.
      const total = d.saldo;
      const enlace = metodo ? enlaceCobro(cfg, metodo, { importe: total, clienteId: d.cliente.id, referencia: `rec-${d.cliente.id.replace(/_/g, "-")}-${hoy}` }) : null;
      return {
        cliente: d.cliente,
        total,
        fiados: d.fiados,
        vence,
        diasVencido: diasEntre(vence, hoy),
        enlace,
        mensaje: mensajeRecordatorio(cfg, d.cliente, total, d.fiados, vence, hoy, enlace, base),
      } satisfies Recordatorio;
    })
    .filter((r): r is Recordatorio => r !== null)
    .sort((a, b) => b.diasVencido - a.diasVencido || b.total - a.total)
    .slice(0, cfg.recordatorios.maxPorDia);
}

/** Fiados que vencen en los próximos días (aviso para el dueño, sin mensaje). */
export function proximosVencimientos(e: Estado, hoy: string, dias = 3) {
  return deudores(e, hoy).filter((d) => d.vence && d.vence > hoy && diasEntre(hoy, d.vence) <= dias);
}

/** Registra que el dueño envió UN recordatorio. Rechaza si hoy no tocaba (evita duplicados). */
export function marcarEnviado(e: Estado, cfg: ConfigNegocio, clienteId: string, hoy: string): Estado {
  const r = recordatoriosDeHoy(e, cfg, hoy).find((x) => x.cliente.id === clienteId);
  if (!r) throw new ErrorLibreta("Hoy no hay recordatorio pendiente para esa persona.");
  const nuevo = structuredClone(e);
  nuevo.recordatorios.push({ clienteId, fecha: hoy, importe: r.total });
  return nuevo;
}
