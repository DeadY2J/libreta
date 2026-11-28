/**
 * Números tal como se dicen o se escriben: "dos mil quinientos", "treinta y cinco",
 * "15.000", "1,5", "medio". Agrupa cada número en un solo token con su valor.
 * Las palabras de dinero regionales ("lucas", "palos"…) se resuelven en el parser.
 */
import type { Token } from "./normalizar";

const UNIDADES: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18,
  diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23,
  veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
};
const DECENAS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const CENTENAS: Record<string, number> = {
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600,
  setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};
const FRACCIONES: Record<string, number> = { medio: 0.5, media: 0.5 };

/** "15.000" → 15000; "1.500,50" → 1500.5; "1,5" → 1.5; "2.5" → 2.5; "15000" → 15000. */
export function numeroEscrito(s: string): number | null {
  if (!/^\d[\d.,]*$/.test(s)) return null;
  let x = s;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x)) x = x.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+$/.test(x)) x = x.replace(/,/g, "");
  else x = x.replace(",", ".");
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

function valorPalabra(t: string): number | undefined {
  return UNIDADES[t] ?? DECENAS[t] ?? CENTENAS[t] ?? FRACCIONES[t];
}

/** Agrupa secuencias numéricas en tokens con valor. No modifica el array recibido. */
export function agruparNumeros(tokens: Token[]): Token[] {
  const salida: Token[] = [];
  let i = 0;
  while (i < tokens.length) {
    const inicio = i;
    let total = 0;
    let actual = 0;
    let hay = false;
    let ultimo: "unidad" | "decena" | "centena" | "mil" | "escrito" | null = null;

    while (i < tokens.length) {
      const { t } = tokens[i];
      const escrito = numeroEscrito(t);
      if (escrito !== null && !hay) {
        actual = escrito;
        hay = true;
        ultimo = "escrito";
        i++;
        continue;
      }
      if (t === "mil" && (hay || tokens[i + 1]?.t !== "de")) {
        actual = (hay ? actual : 1) * 1000;
        total += actual;
        actual = 0;
        hay = true;
        ultimo = "mil";
        i++;
        continue;
      }
      if ((t === "millon" || t === "millones") && hay) {
        total = (total + actual) * 1_000_000;
        actual = 0;
        ultimo = "mil";
        i++;
        continue;
      }
      if (t === "y" && hay && ultimo === "decena" && UNIDADES[tokens[i + 1]?.t] !== undefined && UNIDADES[tokens[i + 1].t] < 10) {
        i++;
        continue;
      }
      const v = valorPalabra(t);
      if (v === undefined || ultimo === "escrito") break;
      // "un" y "una" solo cuentan como número si empiezan la cifra (son artículos también).
      if (FRACCIONES[t] !== undefined) {
        if (hay && ultimo !== "mil") break;
        actual += v;
        hay = true;
        ultimo = "unidad";
        i++;
        break;
      }
      if (CENTENAS[t] !== undefined) {
        if (hay && actual % 1000 !== 0 && ultimo !== "mil") break;
        actual += v;
        ultimo = "centena";
      } else if (DECENAS[t] !== undefined) {
        if (hay && (ultimo === "decena" || ultimo === "unidad")) break;
        actual += v;
        ultimo = "decena";
      } else {
        if (hay && ultimo === "unidad") break;
        actual += v;
        ultimo = "unidad";
      }
      hay = true;
      i++;
    }

    if (hay) {
      const orig = tokens.slice(inicio, i).map((x) => x.orig).join(" ");
      salida.push({ orig, t: "#", n: total + actual });
    } else {
      salida.push(tokens[i]);
      i++;
    }
  }
  return salida;
}
