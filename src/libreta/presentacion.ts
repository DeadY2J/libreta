/**
 * Guion del modo presentación: los 60 s del vídeo de PROSPECCION.md convertidos en pasos.
 * Puro y testeable: la interfaz solo recorre los pasos y ejecuta cada acción con el motor
 * (las frases se interpretan igual que si las dictara el dueño; nada está escrito a mano).
 */
import { registrarPagoRecibido, saldoCliente, formatoDinero } from "./libreta";
import type { ConfigNegocio } from "./config";
import type { Estado } from "./tipos";

export type Seccion = "libreta" | "cobros" | "resumen" | "simulador";

export type Accion =
  | { tipo: "rotulo" }
  | { tipo: "dictar"; frase: string }
  | { tipo: "seccion"; seccion: Seccion }
  | { tipo: "pago"; clienteId: string }
  | { tipo: "escuchar" };

export type Paso = { segundo: number; rotulo: string; accion: Accion };

/** Duración total del guion, en segundos. */
export const DURACION_PRESENTACION = 60;

/** Negocio con el que se graba el vídeo (el almacén de Argentina). */
export const NEGOCIO_PRESENTACION = "almacen-rosa";

export const PASOS: Paso[] = [
  { segundo: 0, rotulo: "¿Cuánto te deben tus clientes? ¿Seguro?", accion: { tipo: "seccion", seccion: "libreta" } },
  { segundo: 5, rotulo: "Le hablas como a un socio.", accion: { tipo: "dictar", frase: "Le fié dos kilos de carne a doña Marta, me paga el viernes" } },
  { segundo: 15, rotulo: "Entiende cómo hablas. Calcula el precio solo.", accion: { tipo: "seccion", seccion: "cobros" } },
  { segundo: 22, rotulo: "El día acordado te prepara un mensaje amable. Uno por persona. Lo envías tú.", accion: { tipo: "rotulo" } },
  { segundo: 32, rotulo: "Cuando paga, la libreta se actualiza sola.", accion: { tipo: "pago", clienteId: "carlos" } },
  { segundo: 42, rotulo: "Cada semana, tu resumen en voz.", accion: { tipo: "escuchar" } },
  { segundo: 50, rotulo: "Y antes de tocar precios, haz la cuenta.", accion: { tipo: "dictar", frase: "¿Y si subo la carne un 10 %?" } },
  { segundo: 57, rotulo: "Libreta. Tu socio contable por notas de voz.", accion: { tipo: "rotulo" } },
];

/**
 * Pago de prueba del guion: el cliente salda lo que debe, igual que con el enlace de pago simulado.
 * Devuelve null si no debe nada (por ejemplo, si ya se ejecutó el paso).
 */
export function pagoDePresentacion(estado: Estado, cfg: ConfigNegocio, clienteId: string, hoy: string): { estado: Estado; aviso: string } | null {
  const debe = saldoCliente(estado, clienteId);
  if (debe <= 0) return null;
  const { estado: nuevo } = registrarPagoRecibido(estado, cfg, clienteId, debe, hoy);
  const nombre = estado.clientes.find((c) => c.id === clienteId)?.nombre ?? "Tu cliente";
  return { estado: nuevo, aviso: `💰 *${nombre}* pagó *${formatoDinero(cfg, debe)}* con el enlace de prueba. Ya lo desconté de lo que debía.` };
}
