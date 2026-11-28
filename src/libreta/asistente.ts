/**
 * Orquesta una frase del dueño: interpretación (reglas o la que llegue del LLM,
 * ya validada) → libreta → respuesta en español neutro con tuteo.
 * Puro: recibe el estado y devuelve el estado nuevo; no guarda nada.
 */
import type { ConfigNegocio } from "./config";
import { ErrorLibreta, buscarCliente, caja, deshacerUltimo, deudores, formatoDinero, gastosPorCategoria, registrar, saldoCliente, semanaDe } from "./libreta";
import { interpretar } from "./parser";
import { resumenSemanal } from "./resumen";
import { simular } from "./simulador";
import { fechaLarga } from "./texto/fechas";
import type { Estado, Interpretacion } from "./tipos";

export type Respuesta = {
  estado: Estado;
  interpretacion: Interpretacion;
  texto: string;
  /** Movimiento recién anotado (la interfaz lo resalta en la libreta). */
  destacado?: string;
  /** true si cambió la libreta. */
  cambio: boolean;
};

export function ejemplos(cfg: ConfigNegocio): string[] {
  return cfg.ejemplos.map((e) => `«${e}»`);
}

function ayuda(cfg: ConfigNegocio): string {
  return `Dime lo que pasa en el negocio como se lo contarías a un socio y lo anoto. Por ejemplo:\n${ejemplos(cfg).map((e) => `• ${e}`).join("\n")}`;
}

function ejemploDe(cfg: ConfigNegocio, re: RegExp, otro: string): string {
  return `«${cfg.ejemplos.find((e) => re.test(e)) ?? otro}»`;
}

function textoIncompleto(i: Extract<Interpretacion, { tipo: "incompleto" }>, cfg: ConfigNegocio): string {
  const fiado = ejemploDe(cfg, /fié|apúnta|deber/i, "le fié un kilo de pan a doña Marta");
  if (i.falta === "separar") return "Ahí hay dos cosas a la vez. Dímelas por separado, primero la venta y después el fiado, y anoto cada una.";
  if (i.intencion === "fiado" && i.falta === "cliente") return `¿A quién se lo fiaste? Dímelo con el nombre, por ejemplo: ${fiado}.`;
  if (i.intencion === "fiado") return `¿Cuánto fue? Dime el producto o el importe, por ejemplo: ${fiado}.`;
  if (i.intencion === "cobro") return `¿Quién te pagó? Por ejemplo: ${ejemploDe(cfg, /pagó|bizum/i, "Marta me pagó la mitad")}.`;
  if (i.intencion === "gasto") return `¿De cuánto fue el gasto? Por ejemplo: ${ejemploDe(cfg, /pagué/i, "pagué el alquiler, 300")}.`;
  if (i.intencion === "simulacion") return `¿De qué producto y cuánto lo cambiarías? Por ejemplo: ${ejemploDe(cfg, /y si/i, "¿y si subo el pan un 10 %?")}.`;
  return `¿De cuánto fue la venta? Por ejemplo: ${ejemploDe(cfg, /vend|hice/i, "vendí 2500")}.`;
}

/**
 * Procesa una frase. Si se pasa `interpretacion` (p. ej. la del LLM), se usa en
 * lugar del parser por reglas.
 */
export function responder(estado: Estado, cfg: ConfigNegocio, texto: string, hoy: string, opciones: { interpretacion?: Interpretacion; ahora?: number } = {}): Respuesta {
  const i = opciones.interpretacion ?? interpretar(texto, cfg, hoy, estado.clientes);
  const f = (n: number) => formatoDinero(cfg, n);
  const sinCambio = (t: string): Respuesta => ({ estado, interpretacion: i, texto: t, cambio: false });

  try {
    switch (i.tipo) {
      case "venta":
      case "gasto":
      case "fiado":
      case "cobro": {
        const { estado: nuevo, efecto } = registrar(estado, cfg, i, { texto, ahora: opciones.ahora });
        const hoyCaja = caja(nuevo, cfg, hoy, hoy);
        let t: string;
        if (efecto.tipo === "venta") {
          t = `Anotado ✅ Venta${efecto.movimiento.items ? ` de ${efecto.movimiento.concepto}` : ""}: *${f(efecto.movimiento.importe)}*.`;
          if (efecto.movimiento.fecha === hoy) t += `\nHoy llevas *${f(hoyCaja.ventas)}* en ventas.`;
          else t += `\nLa anoté el ${fechaLarga(efecto.movimiento.fecha)}.`;
        } else if (efecto.tipo === "gasto") {
          const cat = cfg.categoriasGasto.find((c) => c.id === efecto.movimiento.categoriaId)?.nombre ?? "Otros";
          t = `Anotado el gasto 🧾 ${efecto.movimiento.concepto} (${cat.toLowerCase()}): *${f(efecto.movimiento.importe)}*.\nLa caja de hoy va en *${f(hoyCaja.neto)}*.`;
        } else if (efecto.tipo === "fiado") {
          const cuando = efecto.fiado.vence ? `Te aviso el *${fechaLarga(efecto.fiado.vence)}* para recordárselo.` : "No quedó fecha de pago; si me la dices cuando fíes, te aviso ese día.";
          t = `Anotado en la libreta 📒 *${efecto.cliente.nombre}*: ${efecto.movimiento.concepto === "Fiado" ? "fiado" : efecto.movimiento.concepto}, *${f(efecto.movimiento.importe)}*.\n${cuando}`;
          if (efecto.saldo > efecto.movimiento.importe) t += `\nEn total te debe *${f(efecto.saldo)}*.`;
        } else if (efecto.tipo === "cobro") {
          t = `¡Bien! 💰 *${efecto.cliente.nombre}* pagó *${f(efecto.movimiento.importe)}*.`;
          t += efecto.saldo > 0 ? `\nLe queda pendiente *${f(efecto.saldo)}*.` : "\nYa no debe nada. 🎉";
          if (efecto.sobrante > 0) t += `\nPagó ${f(efecto.sobrante)} de más; lo sumé a la caja.`;
        } else t = "Anotado.";
        return { estado: nuevo, interpretacion: i, texto: t, destacado: efecto.movimiento.id, cambio: true };
      }
      case "deshacer": {
        const { estado: nuevo, efecto } = deshacerUltimo(estado);
        return { estado: nuevo, interpretacion: i, texto: `Listo, borré lo último: ${efecto.movimiento.concepto} (${f(efecto.movimiento.importe)}).`, cambio: true };
      }
      case "simulacion":
        return sinCambio(simular(estado, cfg, hoy, i.productoId, i.cambioPct).texto);
      case "consulta": {
        if (i.pregunta === "ayuda") return sinCambio(ayuda(cfg));
        if (i.pregunta === "resumen") return sinCambio(resumenSemanal(estado, cfg, hoy).texto);
        if (i.pregunta === "deuda_cliente" && i.cliente) {
          const c = buscarCliente(estado, i.cliente);
          if (!c) return sinCambio(`No tengo a ${i.cliente.nombre} en la libreta.`);
          const saldo = saldoCliente(estado, c.id);
          return sinCambio(saldo > 0 ? `*${c.nombre}* te debe *${f(saldo)}*.` : `*${c.nombre}* no te debe nada.`);
        }
        if (i.pregunta === "deudores" || i.pregunta === "deuda_cliente") {
          const d = deudores(estado, hoy);
          if (!d.length) return sinCambio("Nadie te debe nada. 🎉");
          const total = d.reduce((a, x) => a + x.saldo, 0);
          const lineas = d.slice(0, 8).map((x) => `• ${x.cliente.nombre}: *${f(x.saldo)}*${x.vence ? (x.vencido ? ` (vencido, acordado el ${fechaLarga(x.vence)})` : ` (paga el ${fechaLarga(x.vence)})`) : ""}`);
          return sinCambio(`Te deben *${f(total)}* entre ${d.length === 1 ? "una persona" : `${d.length} personas`}:\n${lineas.join("\n")}`);
        }
        if (i.pregunta === "gastos") {
          const { desde, hasta } = semanaDe(hoy);
          const g = gastosPorCategoria(estado, cfg, desde, hasta);
          if (!g.length) return sinCambio("Esta semana no anotaste gastos.");
          return sinCambio(`Gastos de esta semana:\n${g.map((x) => `• ${x.nombre}: *${f(x.total)}*`).join("\n")}`);
        }
        const semana = i.pregunta === "caja_semana";
        const r = semana ? caja(estado, cfg, semanaDe(hoy).desde, hoy) : caja(estado, cfg, hoy, hoy);
        return sinCambio(
          `${semana ? "Esta semana" : "Hoy"}: ventas *${f(r.ventas)}*, cobros de fiados *${f(r.cobros)}*, gastos *${f(r.gastos)}*.\nTe queda *${f(r.neto)}*.` +
            (r.fiadoNuevo > 0 ? `\nAdemás fiaste ${f(r.fiadoNuevo)}.` : ""),
        );
      }
      case "incompleto":
        return sinCambio(textoIncompleto(i, cfg));
      default:
        return sinCambio(`No te entendí del todo y prefiero no anotar nada dudoso. Prueba así:\n${ejemplos(cfg).slice(0, 4).map((e) => `• ${e}`).join("\n")}`);
    }
  } catch (e) {
    if (e instanceof ErrorLibreta) return sinCambio(e.message);
    throw e;
  }
}
