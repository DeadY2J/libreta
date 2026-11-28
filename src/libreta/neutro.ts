/**
 * Control de español neutro: detecta voseo y modismos regionales en los textos
 * que GENERA la app (respuestas del chat, recordatorios, resumen, interfaz).
 * Los tests lo pasan sobre todas las plantillas con los tres negocios demo.
 * El parser, en cambio, sí entiende estos modismos cuando los dice el dueño.
 *
 * Usa límites de palabra con Unicode (\p{L}) porque \b de JavaScript no
 * reconoce letras con tilde: /mirá\b/ no detectaría "mirá".
 */

const L = "\\p{L}";
const palabra = (cuerpo: string) => new RegExp(`(?<![${L}])(?:${cuerpo})(?![${L}])`, "iu");

const prohibidas: { patron: RegExp; motivo: string }[] = [
  { patron: palabra("vos"), motivo: "voseo" },
  {
    patron: palabra(
      "tenés|podés|querés|sabés|hacés|venís|decís|sos|mirá|fijate|escribí|probá|avisá|contame|decime|pasame|dejame|pagás|debés|llamá|anotá",
    ),
    motivo: "voseo",
  },
  { patron: palabra("che"), motivo: "modismo (AR/UY)" },
  { patron: palabra("acá"), motivo: "regionalismo: usa «aquí»" },
  { patron: palabra("re (?:bueno|lindo|linda|fácil|rápido)"), motivo: "modismo (AR)" },
  {
    patron: palabra(
      "pana|güey|wey|chévere|bacán|laburo|boludo|chamba|parce|cachai|guagua|lucas?|guita|plata|lana|varos|pavos|pasta|mola|vale tío|tío|órale|neta|chido|fiao",
    ),
    motivo: "modismo regional",
  },
  { patron: palabra("turnos?"), motivo: "usa «cita»" },
  { patron: palabra("señas?"), motivo: "usa «anticipo»" },
];

export function buscarModismos(texto: string): string[] {
  return prohibidas.filter((p) => p.patron.test(texto)).map((p) => `${texto.match(p.patron)?.[0]} (${p.motivo})`);
}

export function esNeutro(texto: string): boolean {
  return buscarModismos(texto).length === 0;
}
