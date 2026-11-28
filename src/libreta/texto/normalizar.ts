/**
 * Normalización y tokenización de lo que dice o escribe el dueño.
 * Cada token guarda su forma original (para nombres propios) y la normalizada
 * (minúsculas, sin tildes, ñ → n), que es la que usan las reglas.
 */

export type Token = {
  /** Forma original, con mayúsculas y tildes. */
  orig: string;
  /** Forma normalizada: minúsculas, sin tildes. "#" si es un número ya resuelto. */
  t: string;
  /** Valor numérico, si el token es (o resume) un número. */
  n?: number;
};

export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Separa en palabras. "$15.000" → ["$", "15.000"]; "15k" → ["15", "k"]; "10%" → ["10", "%"]. */
export function tokenizar(texto: string): Token[] {
  const limpio = texto
    .replace(/[¿?¡!;:"“”()«»]/g, " ")
    .replace(/([$€%])/g, " $1 ")
    .replace(/(\d)(k|mil|lucas?|kg|kilos?)\b/gi, "$1 $2")
    .replace(/,(?!\d)/g, " ")
    .replace(/\.(?!\d)/g, " ");
  return limpio
    .split(/\s+/)
    .filter(Boolean)
    .map((orig) => ({ orig, t: normalizar(orig) }));
}

/** Busca una secuencia de palabras normalizadas dentro de los tokens; devuelve el índice de inicio o -1. */
export function buscarFrase(tokens: Token[], frase: string, desde = 0, usados?: Set<number>): number {
  const partes = normalizar(frase).split(/\s+/).filter(Boolean);
  if (!partes.length) return -1;
  for (let i = desde; i <= tokens.length - partes.length; i++) {
    let ok = true;
    for (let j = 0; j < partes.length; j++) {
      if (tokens[i + j].t !== partes[j] || usados?.has(i + j)) {
        ok = false;
        break;
      }
    }
    if (ok) return i;
  }
  return -1;
}

export function capitalizar(palabra: string): string {
  return palabra.charAt(0).toLocaleUpperCase("es") + palabra.slice(1);
}
