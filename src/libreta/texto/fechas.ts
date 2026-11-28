/**
 * Fechas como "YYYY-MM-DD" (sin horas ni zona: la fecha de hoy la da quien llama,
 * ya en la zona horaria del negocio). Incluye el reconocimiento de fechas dichas:
 * "el viernes", "mañana", "la otra semana", "a fin de mes", "el 15 de diciembre", "ayer".
 */
import type { Token } from "./normalizar";

const aUTC = (f: string) => {
  const [a, m, d] = f.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
};
const deUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function sumarDias(fecha: string, dias: number): string {
  return deUTC(aUTC(fecha) + dias * 86_400_000);
}

/** 0 = domingo … 6 = sábado */
export function diaSemana(fecha: string): number {
  return new Date(aUTC(fecha)).getUTCDay();
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUTC(hasta) - aUTC(desde)) / 86_400_000);
}

export function ultimoDiaMes(fecha: string): string {
  const [a, m] = fecha.split("-").map(Number);
  return deUTC(Date.UTC(a, m, 0));
}

/** Lunes de la semana de la fecha. */
export function lunesDe(fecha: string): string {
  return sumarDias(fecha, -((diaSemana(fecha) + 6) % 7));
}

export const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS_N = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES_N = MESES.map((m) => m.normalize("NFD").replace(/[̀-ͯ]/g, "")).concat(["setiembre"]);

/** "viernes 28 de noviembre" */
export function fechaLarga(fecha: string): string {
  const [, m, d] = fecha.split("-").map(Number);
  return `${DIAS[diaSemana(fecha)]} ${d} de ${MESES[m - 1]}`;
}

/** "28/11" */
export function fechaCorta(fecha: string): string {
  const [, m, d] = fecha.split("-").map(Number);
  return `${d}/${m}`;
}

export type FechaDicha = { fecha: string; sentido: "pasado" | "futuro" | "hoy"; usados: number[] };

/**
 * Busca una fecha dicha en los tokens (ya con números agrupados).
 * Devuelve la primera que encuentra y los índices de los tokens que la forman.
 */
export function extraerFecha(tk: Token[], hoy: string): FechaDicha | null {
  const t = (i: number) => tk[i]?.t;
  let hoyDicho: FechaDicha | null = null;
  for (let i = 0; i < tk.length; i++) {
    const w = t(i);
    // ayer / anteayer / antier
    if (w === "ayer" && t(i - 1) !== "antes") return { fecha: sumarDias(hoy, -1), sentido: "pasado", usados: [i] };
    if (w === "anteayer" || w === "antier") return { fecha: sumarDias(hoy, -2), sentido: "pasado", usados: [i] };
    if (w === "antes" && t(i + 1) === "de" && t(i + 2) === "ayer") return { fecha: sumarDias(hoy, -2), sentido: "pasado", usados: [i, i + 1, i + 2] };
    // pasado mañana / mañana (no "esta mañana", "por la mañana", "a la mañana")
    if (w === "pasado" && t(i + 1) === "manana") return { fecha: sumarDias(hoy, 2), sentido: "futuro", usados: [i, i + 1] };
    if (w === "manana" && !["esta", "la", "una", "cada"].includes(t(i - 1) ?? "")) return { fecha: sumarDias(hoy, 1), sentido: "futuro", usados: [i] };
    // día de la semana: siempre el próximo (si hoy es viernes, "el viernes" es el de la semana que viene)
    const d = DIAS_N.indexOf(w ?? "");
    if (d >= 0) {
      const usados = [i];
      if (["el", "este", "para", "hasta"].includes(t(i - 1) ?? "")) usados.push(i - 1);
      if (t(i + 1) === "que" && t(i + 2) === "viene") usados.push(i + 1, i + 2);
      let delta = (d - diaSemana(hoy) + 7) % 7 || 7;
      return { fecha: sumarDias(hoy, delta), sentido: "futuro", usados };
    }
    // la semana que viene / la próxima semana / la otra semana / la semana próxima
    if (w === "semana") {
      const antes = t(i - 1);
      if (antes === "proxima" || antes === "otra" || (t(i + 1) === "que" && t(i + 2) === "viene") || t(i + 1) === "proxima") {
        const usados = [i - 1, i, i + 1, i + 2].filter((k) => k >= 0 && k < tk.length && ["la", "proxima", "otra", "semana", "que", "viene"].includes(t(k)!));
        return { fecha: sumarDias(hoy, 7), sentido: "futuro", usados };
      }
    }
    // en N días / en N semanas / en una semana
    if (w === "en" && tk[i + 1]?.n !== undefined && ["dias", "dia", "semanas", "semana"].includes(t(i + 2) ?? "")) {
      const n = tk[i + 1].n!;
      const dias = t(i + 2)!.startsWith("semana") ? n * 7 : n;
      return { fecha: sumarDias(hoy, Math.round(dias)), sentido: "futuro", usados: [i, i + 1, i + 2] };
    }
    // fin de mes / principio de mes / la quincena
    if (w === "fin" && t(i + 1) === "de" && t(i + 2) === "mes") return { fecha: ultimoDiaMes(hoy), sentido: "futuro", usados: [i, i + 1, i + 2] };
    if ((w === "principio" || w === "principios" || w === "primero") && t(i + 1) === "de" && t(i + 2) === "mes") {
      return { fecha: sumarDias(ultimoDiaMes(hoy), 1), sentido: "futuro", usados: [i, i + 1, i + 2] };
    }
    if (w === "quincena" && t(i - 1) === "la") {
      const dia = Number(hoy.slice(8));
      const fecha = dia < 15 ? `${hoy.slice(0, 8)}15` : ultimoDiaMes(hoy);
      return { fecha, sentido: "futuro", usados: [i - 1, i] };
    }
    // el 15 / el 15 de diciembre / el día 15
    const despuesDeEl = w === "el" || w === "dia";
    if (despuesDeEl && tk[i + 1]?.n !== undefined && Number.isInteger(tk[i + 1].n) && tk[i + 1].n! >= 1 && tk[i + 1].n! <= 31) {
      const dia = tk[i + 1].n!;
      const usados = [i, i + 1];
      let [a, m] = hoy.split("-").map(Number);
      const mes = t(i + 2) === "de" ? MESES_N.indexOf(t(i + 3) ?? "") : -1;
      if (mes >= 0) {
        usados.push(i + 2, i + 3);
        const m2 = mes === 12 ? 9 : mes + 1;
        if (m2 < m) a += 1;
        m = m2;
      } else if (dia < Number(hoy.slice(8))) {
        m += 1;
        if (m > 12) {
          m = 1;
          a += 1;
        }
      }
      const fecha = `${a}-${String(m).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
      if (Number.isNaN(Date.parse(fecha)) || deUTC(aUTC(fecha)) !== fecha) continue;
      return { fecha, sentido: fecha < hoy ? "pasado" : fecha === hoy ? "hoy" : "futuro", usados };
    }
    // "hoy" solo cuenta si no se dice otra fecha ("hoy le fié… me paga el viernes").
    if (w === "hoy" && !hoyDicho) hoyDicho = { fecha: hoy, sentido: "hoy", usados: [i] };
  }
  return hoyDicho;
}
