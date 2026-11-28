import { describe, expect, it } from "vitest";
import { diaSemana, extraerFecha, lunesDe, ultimoDiaMes } from "@/libreta/texto/fechas";
import { tokenizar } from "@/libreta/texto/normalizar";
import { agruparNumeros, numeroEscrito } from "@/libreta/texto/numeros";

const HOY = "2026-11-28"; // sábado
const nums = (t: string) => agruparNumeros(tokenizar(t)).filter((x) => x.n !== undefined).map((x) => x.n);
const fecha = (t: string) => extraerFecha(agruparNumeros(tokenizar(t)), HOY)?.fecha ?? null;

describe("números dichos y escritos", () => {
  it("entiende cifras escritas con separadores latinos", () => {
    expect(numeroEscrito("15.000")).toBe(15000);
    expect(numeroEscrito("1.500,50")).toBe(1500.5);
    expect(numeroEscrito("1,5")).toBe(1.5);
    expect(numeroEscrito("2.5")).toBe(2.5);
    expect(numeroEscrito("abc")).toBeNull();
  });

  it("entiende números en palabras", () => {
    expect(nums("dos mil quinientos")).toEqual([2500]);
    expect(nums("treinta y cinco")).toEqual([35]);
    expect(nums("ciento veinte")).toEqual([120]);
    expect(nums("mil quinientos")).toEqual([1500]);
    expect(nums("un millón doscientos mil")).toEqual([1_200_000]);
    expect(nums("15 mil")).toEqual([15000]);
    expect(nums("quince lucas")).toEqual([15]); // el multiplicador "lucas" lo aplica el parser
  });

  it("separa cantidades distintas", () => {
    expect(nums("dos kilos y medio kilo")).toEqual([2, 0.5]);
    expect(nums("tres cortes y un tinte")).toEqual([3, 1]);
    expect(nums("15k")).toEqual([15]);
  });
});

describe("fechas dichas", () => {
  it("calcula días de la semana siempre hacia adelante", () => {
    expect(diaSemana(HOY)).toBe(6);
    expect(fecha("me paga el viernes")).toBe("2026-12-04");
    expect(fecha("me paga el sábado")).toBe("2026-12-05"); // hoy es sábado: el de la semana que viene
    expect(fecha("el lunes que viene")).toBe("2026-11-30");
  });

  it("entiende expresiones relativas de varios países", () => {
    expect(fecha("mañana")).toBe("2026-11-29");
    expect(fecha("pasado mañana")).toBe("2026-11-30");
    expect(fecha("la otra semana")).toBe("2026-12-05");
    expect(fecha("la semana que viene")).toBe("2026-12-05");
    expect(fecha("en 10 días")).toBe("2026-12-08");
    expect(fecha("a fin de mes")).toBe("2026-11-30");
    expect(fecha("a principios de mes")).toBe("2026-12-01");
    expect(fecha("la quincena")).toBe("2026-11-30");
    expect(fecha("ayer")).toBe("2026-11-27");
    expect(fecha("antier")).toBe("2026-11-26");
  });

  it("entiende días del mes y pasa al mes siguiente si ya pasó", () => {
    expect(fecha("el 30")).toBe("2026-11-30");
    expect(fecha("el 5")).toBe("2026-12-05");
    expect(fecha("el 15 de enero")).toBe("2027-01-15");
    expect(fecha("el 31 de febrero")).toBeNull();
  });

  it("no confunde 'esta mañana' con mañana y prefiere otra fecha a 'hoy'", () => {
    expect(fecha("esta mañana vendí pan")).toBeNull();
    expect(fecha("hoy le fié pan, me paga el lunes")).toBe("2026-11-30");
  });

  it("utilidades de calendario", () => {
    expect(lunesDe(HOY)).toBe("2026-11-23");
    expect(ultimoDiaMes("2028-02-10")).toBe("2028-02-29");
  });
});
