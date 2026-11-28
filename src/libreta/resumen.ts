/**
 * Resumen semanal: últimos 7 días comparados con los 7 anteriores.
 * Devuelve una versión para leer (con *negritas* de WhatsApp) y otra para
 * escuchar con speechSynthesis (frases cortas, sin símbolos).
 */
import type { ConfigNegocio } from "./config";
import { caja, deudores, formatoDinero, gastosPorCategoria, rangoDias, unidadesVendidas, type Caja } from "./libreta";
import { sumarDias } from "./texto/fechas";
import type { Estado } from "./tipos";

export type Resumen = {
  desde: string;
  hasta: string;
  actual: Caja;
  anterior: Caja;
  variacionVentasPct: number | null;
  productoEstrella: { nombre: string; importe: number } | null;
  gastoPrincipal: { nombre: string; total: number } | null;
  fiadoPendiente: number;
  personasQueDeben: number;
  vencidos: number;
  consejo: string;
  texto: string;
  audio: string;
};

const NOMBRE_MONEDA: Record<string, string> = { ARS: "pesos", MXN: "pesos", EUR: "euros", BRL: "reales", COP: "pesos" };

export function dineroHablado(cfg: ConfigNegocio, n: number): string {
  const r = cfg.moneda === "ARS" ? Math.round(n) : Math.round(n * 100) / 100;
  const entero = Math.trunc(r);
  const cent = Math.round((r - entero) * 100);
  const base = `${new Intl.NumberFormat(cfg.locale, { maximumFractionDigits: 0 }).format(entero)} ${NOMBRE_MONEDA[cfg.moneda] ?? cfg.moneda}`;
  return cent ? `${base} con ${cent}` : base;
}

export function resumenSemanal(e: Estado, cfg: ConfigNegocio, hoy: string): Resumen {
  const { desde, hasta } = rangoDias(hoy, 7);
  const ant = { desde: sumarDias(desde, -7), hasta: sumarDias(desde, -1) };
  const actual = caja(e, cfg, desde, hasta);
  const anterior = caja(e, cfg, ant.desde, ant.hasta);
  const variacionVentasPct = anterior.ventas > 0 ? Math.round(((actual.ventas - anterior.ventas) / anterior.ventas) * 100) : null;

  const vendidos = [...unidadesVendidas(e, desde, hasta).entries()].sort((a, b) => b[1].importe - a[1].importe);
  const estrella = vendidos[0] ? { nombre: cfg.productos.find((p) => p.id === vendidos[0][0])?.nombre ?? vendidos[0][0], importe: vendidos[0][1].importe } : null;
  const gastos = gastosPorCategoria(e, cfg, desde, hasta);
  const gastoPrincipal = gastos[0] ? { nombre: gastos[0].nombre, total: gastos[0].total } : null;
  const deben = deudores(e, hoy);
  const fiadoPendiente = deben.reduce((a, d) => a + d.saldo, 0);
  const vencidos = deben.filter((d) => d.vencido).length;

  let consejo: string;
  if (actual.gastos > actual.ventas + actual.cobros) consejo = "Esta semana gastaste más de lo que entró. Revisa los gastos grandes antes de reponer.";
  else if (vencidos > 0) consejo = `Tienes ${vencidos === 1 ? "una persona" : `${vencidos} personas`} con pagos vencidos. Revisa los recordatorios de hoy y envíalos uno a uno.`;
  else if (actual.ventas > 0 && fiadoPendiente > actual.ventas * 0.25) consejo = "Lo que te deben ya supera la cuarta parte de tus ventas de la semana. Conviene fiar con fecha de pago.";
  else if (variacionVentasPct !== null && variacionVentasPct < -10) consejo = "Vendiste menos que la semana pasada. Prueba el simulador antes de tocar precios.";
  else consejo = "Buena semana. Sigue anotando todo para que los números sean fieles.";

  const f = (n: number) => formatoDinero(cfg, n);
  const comparacion = variacionVentasPct === null ? "" : ` (${variacionVentasPct >= 0 ? "+" : ""}${variacionVentasPct} % frente a la semana anterior)`;
  const lineas = [
    `📒 *Resumen de la semana* · ${cfg.nombre}`,
    `Ventas: *${f(actual.ventas)}*${comparacion}`,
    `Cobros de fiados: *${f(actual.cobros)}*`,
    `Gastos: *${f(actual.gastos)}*${gastoPrincipal ? ` (lo principal: ${gastoPrincipal.nombre.toLowerCase()}, ${f(gastoPrincipal.total)})` : ""}`,
    `Te quedó: *${f(actual.neto)}*`,
    estrella ? `Lo que más vendiste: ${estrella.nombre.toLowerCase()} (${f(estrella.importe)})` : "",
    fiadoPendiente > 0 ? `Te deben: *${f(fiadoPendiente)}* entre ${deben.length === 1 ? "una persona" : `${deben.length} personas`}` : "Nadie te debe nada. 🎉",
    `💡 ${consejo}`,
  ].filter(Boolean);

  const h = (n: number) => dineroHablado(cfg, n);
  const audio = [
    `Hola, ${cfg.dueno}. Este es tu resumen de la semana.`,
    `Vendiste ${h(actual.ventas)}${variacionVentasPct === null ? "" : `, un ${Math.abs(variacionVentasPct)} por ciento ${variacionVentasPct >= 0 ? "más" : "menos"} que la semana anterior`}.`,
    actual.cobros > 0 ? `Cobraste ${h(actual.cobros)} de fiados.` : "",
    `Gastaste ${h(actual.gastos)}.`,
    `Te quedaron ${h(actual.neto)}.`,
    estrella ? `Lo que más vendiste fue ${estrella.nombre.toLowerCase()}.` : "",
    fiadoPendiente > 0 ? `Te deben ${h(fiadoPendiente)}.` : "Nadie te debe nada.",
    consejo,
  ]
    .filter(Boolean)
    .join(" ");

  return { desde, hasta, actual, anterior, variacionVentasPct, productoEstrella: estrella, gastoPrincipal, fiadoPendiente, personasQueDeben: deben.length, vencidos, consejo, texto: lineas.join("\n"), audio };
}
