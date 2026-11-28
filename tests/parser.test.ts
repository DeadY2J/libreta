import { describe, expect, it } from "vitest";
import { barElPuerto as es, almacenRosa as ar, esteticaLupita as mx } from "@/libreta/config";
import { interpretar } from "@/libreta/parser";

const HOY = "2026-11-28"; // sábado

describe("fiados", () => {
  it("el ejemplo del encargo: «le fié dos kilos de carne a doña Marta, me paga el viernes»", () => {
    expect(interpretar("le fié dos kilos de carne a doña Marta, me paga el viernes", ar, HOY)).toEqual({
      tipo: "fiado",
      cliente: { id: "marta", nombre: "Marta Giménez" },
      importe: 19600,
      items: [{ productoId: "carne", nombre: "Carne picada", cantidad: 2, importe: 19600 }],
      fecha: HOY,
      vence: "2026-12-04",
      concepto: "2 kg de carne picada",
    });
  });

  it("modismos de México: «me quedó a deber 300 varos, me paga la otra semana»", () => {
    const r = interpretar("Paty me quedó a deber 300 varos, me paga la otra semana", mx, HOY);
    expect(r).toMatchObject({ tipo: "fiado", cliente: { id: "paty" }, importe: 300, vence: "2026-12-05" });
  });

  it("modismos de España: «apúntale a Manolo dos cañas y un pulpo, me lo paga mañana»", () => {
    const r = interpretar("apúntale a Manolo dos cañas y un pulpo, me lo paga mañana", es, HOY);
    expect(r).toMatchObject({ tipo: "fiado", cliente: { id: "manolo" }, importe: 18.4, vence: "2026-11-29" });
  });

  it("«se llevó… me paga el lunes» también es fiado, con varios productos", () => {
    const r = interpretar("Marta se llevó pan y leche, me paga el lunes", ar, HOY);
    expect(r).toMatchObject({ tipo: "fiado", importe: 2600 + 1450, vence: "2026-11-30" });
  });

  it("crea un cliente nuevo por nombre, con o sin mayúscula, y entiende fracciones", () => {
    expect(interpretar("le fié a elena dos leches, me paga a fin de mes", ar, HOY)).toMatchObject({ tipo: "fiado", cliente: { nombre: "Elena" }, importe: 2900, vence: "2026-11-30" });
    expect(interpretar("le fié medio kilo de pan a doña Inés", ar, HOY)).toMatchObject({ cliente: { nombre: "Doña Inés" }, importe: 1300 });
    expect(interpretar("le fié un kilo y medio de queso a Rocío", mx, HOY)).toMatchObject({ tipo: "incompleto" }); // la peluquería no vende queso
  });

  it("un importe dicho manda sobre el precio de lista", () => {
    expect(interpretar("le fié 2 kilos de carne a Marta por 18 mil", ar, HOY)).toMatchObject({ tipo: "fiado", importe: 18000 });
  });

  it("si falta a quién, lo pregunta en vez de anotar", () => {
    expect(interpretar("le fié a un cliente nuevo", ar, HOY)).toEqual({ tipo: "incompleto", intencion: "fiado", falta: "cliente" });
  });

  it("alias con número: «el chico del 3B se llevó una yerba, me la paga el 5»", () => {
    expect(interpretar("el chico del 3B se llevó una yerba, me la paga el 5", ar, HOY)).toMatchObject({ tipo: "fiado", cliente: { id: "julian" }, importe: 4800, vence: "2026-12-05" });
  });
});

describe("cobros de fiados", () => {
  it("total, mitad, importe y método", () => {
    expect(interpretar("Doña Marta me pagó", ar, HOY)).toMatchObject({ tipo: "cobro", cliente: { id: "marta" }, importe: "todo" });
    expect(interpretar("don Carlos me pagó la mitad", ar, HOY)).toMatchObject({ tipo: "cobro", importe: { fraccion: 0.5 } });
    expect(interpretar("don carlos me pagó 5000", ar, HOY)).toMatchObject({ tipo: "cobro", importe: 5000 });
    expect(interpretar("Carmen me pagó por spei", mx, HOY)).toMatchObject({ tipo: "cobro", metodo: "spei" });
    expect(interpretar("Pili me hizo un bizum de 20 euros", es, HOY)).toMatchObject({ tipo: "cobro", cliente: { id: "pili" }, importe: 20, metodo: "bizum" });
  });

  it("«me dejó media luca a cuenta» es un pago parcial, no un fiado", () => {
    expect(interpretar("che, Julián me dejó media luca a cuenta", ar, HOY)).toMatchObject({ tipo: "cobro", cliente: { id: "julian" }, importe: 500 });
  });

  it("«le cobré a don Carlos lo que debía» es cobro, no venta", () => {
    expect(interpretar("le cobré a don Carlos lo que debía", ar, HOY)).toMatchObject({ tipo: "cobro", cliente: { id: "carlos" }, importe: "todo" });
  });
});

describe("ventas y gastos", () => {
  it("ventas con productos, cantidades y precio de lista", () => {
    expect(interpretar("vendí tres kilos de carne y un kilo y medio de queso", ar, HOY)).toMatchObject({ tipo: "venta", importe: 29400 + 17250 });
    expect(interpretar("hoy hice tres cortes y un tinte", mx, HOY)).toMatchObject({ tipo: "venta", importe: 1650 });
    expect(interpretar("hoy hemos vendido 12 menús", es, HOY)).toMatchObject({ tipo: "venta", importe: 156 });
  });

  it("ventas con importe dicho, fecha pasada y método", () => {
    expect(interpretar("hoy entraron 45 mil de caja", ar, HOY)).toMatchObject({ tipo: "venta", importe: 45000 });
    expect(interpretar("vendí 30 lucas", ar, HOY)).toMatchObject({ tipo: "venta", importe: 30000 });
    expect(interpretar("ayer vendí dos yerbas por transferencia", ar, HOY)).toMatchObject({ tipo: "venta", importe: 9600, fecha: "2026-11-27", metodo: "transferencia" });
    expect(interpretar("vendí 4 cafés con tarjeta", es, HOY)).toMatchObject({ tipo: "venta", importe: 6, metodo: "tarjeta" });
  });

  it("gastos con categoría y dinero regional", () => {
    expect(interpretar("pagué la luz, quince lucas", ar, HOY)).toMatchObject({ tipo: "gasto", importe: 15000, categoriaId: "servicios" });
    expect(interpretar("compré mercadería por 80 mil", ar, HOY)).toMatchObject({ tipo: "gasto", importe: 80000, categoriaId: "mercaderia" });
    expect(interpretar("pagué la renta, 6 mil pesos", mx, HOY)).toMatchObject({ tipo: "gasto", importe: 6000, categoriaId: "alquiler" });
    expect(interpretar("gasté 200 en tintes", mx, HOY)).toMatchObject({ tipo: "gasto", importe: 200, categoriaId: "mercaderia" });
    expect(interpretar("pagué la cuota de autónomos, 300 pavos", es, HOY)).toMatchObject({ tipo: "gasto", importe: 300, categoriaId: "impuestos" });
    expect(interpretar("compré 10 kilos de carne al frigorífico por 60 lucas", ar, HOY)).toMatchObject({ tipo: "gasto", importe: 60000, categoriaId: "mercaderia" });
  });

  it("si falta el importe, lo pregunta", () => {
    expect(interpretar("vendí bastante hoy", ar, HOY)).toEqual({ tipo: "incompleto", intencion: "venta", falta: "importe" });
    expect(interpretar("pagué el alquiler", ar, HOY)).toEqual({ tipo: "incompleto", intencion: "gasto", falta: "importe" });
  });
});

describe("consultas, simulaciones y deshacer", () => {
  it("consultas", () => {
    expect(interpretar("¿quién me debe?", ar, HOY)).toEqual({ tipo: "consulta", pregunta: "deudores" });
    expect(interpretar("cuánto me debe don Carlos", ar, HOY)).toMatchObject({ tipo: "consulta", pregunta: "deuda_cliente", cliente: { id: "carlos" } });
    expect(interpretar("¿cuánto vendí esta semana?", mx, HOY)).toEqual({ tipo: "consulta", pregunta: "caja_semana" });
    expect(interpretar("¿en qué gasté esta semana?", es, HOY)).toEqual({ tipo: "consulta", pregunta: "gastos" });
    expect(interpretar("resumen de la semana", es, HOY)).toEqual({ tipo: "consulta", pregunta: "resumen" });
    expect(interpretar("hola", es, HOY)).toEqual({ tipo: "consulta", pregunta: "ayuda" });
  });

  it("simulaciones de precio por porcentaje o precio nuevo", () => {
    expect(interpretar("¿y si subo la carne un 10%?", ar, HOY)).toEqual({ tipo: "simulacion", productoId: "carne", cambioPct: 10 });
    expect(interpretar("¿y si bajo el tinte un 15 por ciento?", mx, HOY)).toEqual({ tipo: "simulacion", productoId: "tinte", cambioPct: -15 });
    expect(interpretar("¿y si pongo el corte a 300?", mx, HOY)).toEqual({ tipo: "simulacion", productoId: "corte", cambioPct: 20 });
  });

  it("pide por separado dos operaciones dichas en una frase", () => {
    expect(interpretar("vendí tres panes y le fié uno a Marta", ar, HOY)).toEqual({ tipo: "incompleto", intencion: "venta", falta: "separar" });
  });

  it("deshacer y frases sin sentido", () => {
    expect(interpretar("borra lo último", ar, HOY)).toEqual({ tipo: "deshacer" });
    expect(interpretar("me equivoqué", ar, HOY)).toEqual({ tipo: "deshacer" });
    expect(interpretar("qué lindo día", ar, HOY)).toEqual({ tipo: "desconocido" });
    expect(interpretar("", ar, HOY)).toEqual({ tipo: "desconocido" });
  });
});
