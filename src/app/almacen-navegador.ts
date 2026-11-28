/**
 * Almacén de la demo: el estado de cada negocio se guarda en el localStorage
 * del navegador de quien usa la demo. Así cada visitante solo ve su libreta y el
 * servidor no guarda datos financieros. Para producción se sustituye por Supabase
 * con RLS por negocio, sin tocar el motor.
 */
import type { ConfigNegocio } from "@/libreta/config";
import { crearEstadoDemo } from "@/libreta/semilla";
import type { Estado } from "@/libreta/tipos";

export const CLAVE_ESTADO = (slug: string) => `libreta:v1:${slug}`;
export const CLAVE_AVISO = (slug: string) => `libreta:aviso:${slug}`;
export const CLAVE_REFERENCIAS = "libreta:pagos-procesados";

export function hoyEn(zonaHoraria: string, fecha = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zonaHoraria, year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}

function pareceEstado(x: unknown, slug: string): x is Estado {
  const e = x as Estado;
  return !!e && e.version === 1 && e.negocio === slug && Array.isArray(e.movimientos) && Array.isArray(e.fiados) && Array.isArray(e.clientes) && Array.isArray(e.recordatorios);
}

export function cargarEstado(cfg: ConfigNegocio, hoy: string): Estado {
  try {
    const crudo = localStorage.getItem(CLAVE_ESTADO(cfg.slug));
    if (crudo) {
      const e = JSON.parse(crudo);
      if (pareceEstado(e, cfg.slug)) return e;
    }
  } catch {
    /* almacenamiento bloqueado o dañado: se empieza de cero */
  }
  return crearEstadoDemo(cfg, hoy);
}

export function guardarEstado(e: Estado) {
  try {
    localStorage.setItem(CLAVE_ESTADO(e.negocio), JSON.stringify(e));
  } catch {
    /* modo privado o sin espacio: la demo sigue funcionando en memoria */
  }
}

export function dejarAviso(slug: string, texto: string) {
  try {
    localStorage.setItem(CLAVE_AVISO(slug), JSON.stringify({ texto, t: Date.now() }));
  } catch {}
}

export function leerAviso(slug: string): string | null {
  try {
    const a = JSON.parse(localStorage.getItem(CLAVE_AVISO(slug)) ?? "null");
    localStorage.removeItem(CLAVE_AVISO(slug));
    return typeof a?.texto === "string" ? a.texto : null;
  } catch {
    return null;
  }
}

export function referenciaUsada(ref: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(CLAVE_REFERENCIAS) ?? "[]") as string[]).includes(ref);
  } catch {
    return false;
  }
}

export function marcarReferencia(ref: string) {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE_REFERENCIAS) ?? "[]") as string[];
    localStorage.setItem(CLAVE_REFERENCIAS, JSON.stringify([...lista.slice(-200), ref]));
  } catch {}
}
