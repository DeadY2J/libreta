/**
 * Intérprete por reglas, sin conexión: convierte una frase del dueño en una
 * `Interpretacion` tipada. Entiende modismos de Argentina, México y España
 * ("le fié", "me quedó a deber", "apúntale", "quince lucas", "veinte pavos")
 * pero nunca los usa para responder.
 *
 * Principio: ante la duda, no anota. Si falta el importe o el cliente,
 * devuelve "incompleto" para que el asistente lo pregunte.
 */
import type { ConfigNegocio, MetodoPagoId, Producto } from "./config";
import { redondear } from "./libreta";
import { extraerFecha } from "./texto/fechas";
import { buscarFrase, capitalizar, normalizar, tokenizar, type Token } from "./texto/normalizar";
import { agruparNumeros } from "./texto/numeros";
import type { Cliente, ImporteCobro, Interpretacion, Item, RefCliente } from "./tipos";

// ── Vocabulario ────────────────────────────────────────────────────────────

/** Palabras de dinero detrás de un número. Valor = multiplicador. */
const MONEDA: Record<string, number> = {
  pesos: 1, peso: 1, euros: 1, euro: 1, eur: 1, ars: 1, mxn: 1, dolares: 1, varos: 1, pavos: 1, mangos: 1, pe: 1, "€": 1, "$": 1,
  lucas: 1000, luca: 1000, k: 1000, palos: 1_000_000, palo: 1_000_000,
};
const UNIDADES_MEDIDA = new Set(["kilo", "kilos", "kg", "litro", "litros", "lt", "docena", "docenas", "unidad", "unidades", "porcion", "porciones", "racion", "raciones", "paquete", "paquetes", "sachet", "sachets", "botella", "botellas", "vaso", "vasos", "taza", "tazas", "servicio", "servicios"]);
const HONORIFICOS = new Set(["dona", "don", "senora", "senor", "sra", "sr", "seno", "dna"]);

/** Palabras comunes que nunca son nombres de persona. */
const COMUNES = new Set(
  ("a al de del la las el los lo le les se me te nos y o e que con sin por para en un una uno unos unas mi su sus " +
    "hoy ayer manana semana mes dia dias viernes lunes martes miercoles jueves sabado domingo fin quincena " +
    "vendi vendimos vendo fie fiado fiada fiao apunta apuntale apunto apunte anota anotale anote anoto pague pago pagaron gaste compre " +
    "cobre cobramos hice hicimos me debe deber debiendo queda quedo lleva llevo trajo dejo dio cuenta libreta todo toda mitad " +
    "gracias hola bueno bien vale ok si no ya tambien otra otro proxima proximo esta este eso esa ese cuanto cuantos quien quienes " +
    "kilo kilos litro litros docena docenas unidad unidades porcion racion paquete pesos euros lucas plata dinero lana pasta guita " +
    "luz agua gas internet alquiler sueldo impuesto mercaderia efectivo transferencia tarjeta bizum spei pix nequi mercado " +
    "alguien nadie gente vecina vecino vecinos cliente clienta clientes senora senor dona don chico chica nene nena pibe piba amigo amiga che oye mira").split(" "),
);

// ── Utilidades ─────────────────────────────────────────────────────────────

const tiene = (s: string, re: RegExp) => re.test(s);


type Contexto = { cfg: ConfigNegocio; hoy: string; clientes: Cliente[]; tk: Token[]; s: string; usados: Set<number> };

/** Productos dichos con su cantidad: "dos kilos de carne", "3 cortes", "un kilo y medio de queso". */
function extraerItems(c: Contexto): Item[] {
  const { cfg, tk, usados } = c;
  const sinonimos = cfg.productos
    .flatMap((p) => p.sinonimos.map((s) => ({ p, s: normalizar(s) })))
    .sort((a, b) => b.s.split(" ").length - a.s.split(" ").length);
  const encontrados: { p: Producto; i: number; largo: number }[] = [];
  for (const { p, s } of sinonimos) {
    let desde = 0;
    for (;;) {
      const i = buscarFrase(tk, s, desde, usados);
      if (i < 0) break;
      const largo = s.split(" ").length;
      // Si el sinónimo es también una categoría de gasto ("café" en "gasté en café"), lo decide el tipo después.
      for (let k = i; k < i + largo; k++) usados.add(k);
      encontrados.push({ p, i, largo });
      desde = i + largo;
    }
  }
  encontrados.sort((a, b) => a.i - b.i);
  const items: Item[] = [];
  for (const { p, i } of encontrados) {
    let j = i - 1;
    let cantidad = 1;
    if (tk[j]?.t === "de") j--;
    // "un kilo y medio"
    if (tk[j]?.n !== undefined && tk[j - 1]?.t === "y" && UNIDADES_MEDIDA.has(tk[j - 2]?.t) && tk[j - 3]?.n !== undefined) {
      cantidad = tk[j - 3].n! + tk[j].n!;
      [j, j - 1, j - 2, j - 3].forEach((k) => usados.add(k));
    } else {
      if (UNIDADES_MEDIDA.has(tk[j]?.t)) {
        usados.add(j);
        j--;
      }
      if (tk[j]?.n !== undefined && !usados.has(j) && !MONEDA[tk[j + 1]?.t]) {
        cantidad = tk[j].n!;
        usados.add(j);
      }
    }
    const previo = items.find((x) => x.productoId === p.id);
    if (previo) {
      previo.cantidad += cantidad;
      previo.importe = redondear(cfg, previo.cantidad * p.precio);
    } else {
      items.push({ productoId: p.id, nombre: p.nombre, cantidad, importe: redondear(cfg, cantidad * p.precio) });
    }
  }
  return items;
}

/** Importe dicho explícitamente: "15 lucas", "$ 3.000", "veinte euros", "media luca". También número suelto como respaldo. */
function extraerImporte(c: Contexto): number | null {
  const { tk, usados } = c;
  let explicito = 0;
  let hayExplicito = false;
  for (let i = 0; i < tk.length; i++) {
    if (tk[i].n === undefined || usados.has(i)) continue;
    const sig = tk[i + 1]?.t;
    const ant = tk[i - 1]?.t;
    if (sig && MONEDA[sig] !== undefined && sig !== "$") {
      const mult = MONEDA[sig];
      explicito += mult > 1 && tk[i].n! >= mult ? tk[i].n! : tk[i].n! * mult;
      hayExplicito = true;
      usados.add(i).add(i + 1);
    } else if (ant === "$" || ant === "€") {
      explicito += tk[i].n!;
      hayExplicito = true;
      usados.add(i).add(i - 1);
    }
  }
  // "una luca" / "un palo" sin número delante ya quedan cubiertos por "un" → 1.
  if (hayExplicito) return explicito;
  // Respaldo: el mayor número suelto que no sea artículo ("una vecina"), hora ("a las 5") ni fecha.
  let mayor: number | null = null;
  for (let i = 0; i < tk.length; i++) {
    const x = tk[i];
    if (x.n === undefined || usados.has(i)) continue;
    if (["un", "una", "uno", "medio", "media"].includes(normalizar(x.orig))) continue;
    if (UNIDADES_MEDIDA.has(tk[i + 1]?.t) || (tk[i - 1]?.t === "y" && UNIDADES_MEDIDA.has(tk[i - 2]?.t))) continue;
    if (tk[i - 1]?.t === "las" || tk[i + 1]?.t === "%" || tk[i + 1]?.t === "por") continue;
    if (mayor === null || x.n > mayor) mayor = x.n;
  }
  return mayor;
}

/** Cliente nombrado en la frase: primero los conocidos (por alias), luego un nombre nuevo. */
function extraerCliente(c: Contexto): RefCliente | null {
  const { tk, clientes, usados } = c;
  let mejor: { cliente: Cliente; largo: number; i: number } | null = null;
  for (const cliente of clientes) {
    const alias = [cliente.nombre, ...cliente.alias].map(normalizar);
    for (const a of alias) {
      const i = buscarFrase(tk, a, 0, usados);
      const largo = a.split(" ").length;
      if (i >= 0 && (!mejor || largo > mejor.largo)) mejor = { cliente, largo, i };
    }
  }
  if (mejor) {
    for (let k = mejor.i; k < mejor.i + mejor.largo; k++) usados.add(k);
    return { id: mejor.cliente.id, nombre: mejor.cliente.nombre };
  }
  const esNombre = (k: number) => {
    const x = tk[k];
    return x && x.n === undefined && !usados.has(k) && /^\p{L}{2,}$/u.test(x.orig) && !COMUNES.has(x.t);
  };
  // "doña Elena", "don Pepe", "la señora Inés"
  for (let i = 0; i < tk.length - 1; i++) {
    if (HONORIFICOS.has(tk[i].t) && esNombre(i + 1)) {
      usados.add(i).add(i + 1);
      return { nombre: `${capitalizar(tk[i].orig.toLowerCase())} ${capitalizar(tk[i + 1].orig)}` };
    }
  }
  // Nombre con mayúscula ("a Elena", "Manolo me pagó") o detrás de "a" ("le fié a elena").
  for (let i = 0; i < tk.length; i++) {
    if (!esNombre(i)) continue;
    const mayuscula = /^\p{Lu}/u.test(tk[i].orig);
    if (mayuscula || tk[i - 1]?.t === "a" || (tk[i - 1]?.t === "la" && tk[i - 2]?.t === "a")) {
      // Nombre compuesto: "Elena Paz"
      let nombre = capitalizar(tk[i].orig);
      usados.add(i);
      if (esNombre(i + 1) && /^\p{Lu}/u.test(tk[i + 1].orig)) {
        nombre += ` ${tk[i + 1].orig}`;
        usados.add(i + 1);
      }
      return { nombre };
    }
  }
  return null;
}

function extraerMetodo(cfg: ConfigNegocio, s: string): MetodoPagoId | undefined {
  const ids = new Set(cfg.metodosPago.map((m) => m.id));
  const candidatos: [RegExp, MetodoPagoId][] = [
    [/\bbizum\b/, "bizum"],
    [/\bspei\b/, "spei"],
    [/\bpix\b/, "pix"],
    [/\bnequi\b/, "nequi"],
    [/\bmercado ?pago\b|\bpor mp\b/, "mercadopago"],
    [/\btransferencia\b|\btransfirio\b|\btransfiri\b/, ids.has("transferencia") ? "transferencia" : "spei"],
    [/\btarjeta\b|\bdebito\b|\bcredito\b|\bdatafono\b|\bposnet\b/, "tarjeta"],
    [/\befectivo\b|\ben mano\b|\bcash\b|\bbilletes\b/, "efectivo"],
  ];
  for (const [re, id] of candidatos) if (re.test(s) && ids.has(id)) return id;
  return undefined;
}

function categoriaGasto(c: Contexto): { id: string; concepto: string } {
  const prioridad = ["servicios", "alquiler", "sueldos", "impuestos", "transporte", "mantenimiento", "mercaderia"];
  const cats = [...c.cfg.categoriasGasto].sort((a, b) => {
    const pa = prioridad.indexOf(a.id);
    const pb = prioridad.indexOf(b.id);
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
  });
  for (const cat of cats) {
    for (const p of cat.palabras) {
      const i = buscarFrase(c.tk, p);
      if (i >= 0) return { id: cat.id, concepto: capitalizar(c.tk.slice(i, i + p.split(" ").length).map((x) => x.orig.toLowerCase()).join(" ")) };
    }
  }
  if (tiene(c.s, /\b(compre|compramos)\b/)) return { id: "mercaderia", concepto: "Compra" };
  return { id: "otros", concepto: "Gasto" };
}

export function conceptoItems(items: Item[], cfg: ConfigNegocio): string {
  return items
    .map((it) => {
      const p = cfg.productos.find((x) => x.id === it.productoId)!;
      const cant = Number.isInteger(it.cantidad) ? String(it.cantidad) : String(it.cantidad).replace(".", ",");
      const unidad = p.unidad === "kg" ? " kg de" : p.unidad === "litro" ? " l de" : p.unidad === "docena" ? " ×" : " ×";
      return `${cant}${unidad} ${p.nombre.toLowerCase()}`;
    })
    .join(", ");
}

// ── Detección de intención ─────────────────────────────────────────────────

const RE = {
  deshacer: /\b(borra|borrar|deshace|deshaz|deshacer|anula|anular|elimina|quita)\b.*\b(ultimo|ultima|eso|anterior)\b|\bme equivoque\b/,
  simulacion: /\b(y si|que pasa si|que pasaria si|simula|si subo|si bajo|si aumento|si rebajo|si pongo|si cobro)\b/,
  ponerA: /\b(pongo|pusiera|poner|cobro|cobrara|cobrar|dejo|vendo)\b.*\ba\b/,
  subir: /\b(subo|subiera|subir|sube|aumento|aumentara|aumentar|encarezco)\b/,
  bajar: /\b(bajo|bajara|bajar|baja|rebajo|rebajar|descuento)\b/,
  pregunta: /^(cuanto|cuanta|quien|quienes|que|como|dime|dame|muestrame|ensename|lista|resumen)\b|\?/,
  deudores: /\b(quien|quienes)\b.*\b(debe|deben|fiado|fiados)\b|\b(lista de|los|mis|ver) fiados\b|\bme deben\b/,
  deudaDe: /\bcuanto\b.*\b(debe|adeuda)\b/,
  gastos: /\b(gaste|gastos|gastado|en que se me va)\b/,
  semana: /\bsemana\b/,
  resumen: /\b(resumen|como me fue|como voy|como vamos|balance)\b/,
  ayuda: /^(ayuda|que puedes hacer|como funciona|hola|buenas)\b/,
  // Cobro de un fiado: tercera persona en pasado ("me pagó", "saldó", "me dejó 2000 a cuenta").
  cobro: /\b(me pago|nos pago|me pagaron|ya pago|pago lo que|pago todo|pago la mitad|pago su|saldo|cancelo|abono|me devolvio|me trajo|me dejo|me dio|me transfirio|me hizo un bizum|me mando)\b/,
  cobroAcento: /(?<!\p{L})pagó(?!\p{L})/u,
  leCobre: /\ble cobre\b/,
  // Fiado: pan-hispano y regional.
  fiadoFuerte: /\b(fie|fiamos|fiado|fiada|fiao|fiar|fiarle|fiale|fiele|me debe|me queda debiendo|me quedo debiendo|me quedo a deber|me queda a deber|quedo a deber|queda a deber|a cuenta|en la libreta|en la cuenta|en su cuenta|a su cuenta|me (lo |la |los |las )?(paga|pagara|pagaria|va a pagar|pasa a pagar|trae)\b|para pagar despues|despues me paga)/,
  fiadoDebil: /\b(apunta|apuntale|apunto|apunte|anota|anotale|anoto|anote|se llevo|se lo llevo|se la llevo|se los llevo|se las llevo)\b/,
  gasto: /\b(pague|pagamos|gaste|gastamos|compre|compramos|me cobraron|nos cobraron|invertimos|inverti|abone|aboné|salio la|vino la factura|llego la factura|factura de|boleta de|recibo de|pago la|pago el|pago de)\b/,
  venta: /\b(vendi|vendimos|vendido|vendida|vendo|venta|ventas|se vendio|se vendieron|cobre|cobramos|hice|hicimos|facture|facturamos|entraron|entro|ingrese|ingresaron|salieron|despache|atendi|caja de hoy|hoy hubo)\b/,
};

function porcentaje(tk: Token[]): number | null {
  for (let i = 0; i < tk.length; i++) {
    if (tk[i].n === undefined) continue;
    if (tk[i + 1]?.t === "%" || (tk[i + 1]?.t === "por" && normalizar(tk[i + 2]?.orig ?? "") === "ciento") || tk[i + 1]?.t === "porciento") return tk[i].n!;
  }
  return null;
}

/**
 * Interpreta una frase. `hoy` es la fecha local del negocio (YYYY-MM-DD).
 * `clientes` son los conocidos (config + los que se fueron creando).
 */
export function interpretar(texto: string, cfg: ConfigNegocio, hoy: string, clientes: Cliente[] = cfg.clientes): Interpretacion {
  const crudo = texto.trim().slice(0, 500);
  if (!crudo) return { tipo: "desconocido" };
  const tk = agruparNumeros(tokenizar(crudo));
  const s = normalizar(crudo).replace(/[¿¡!.,;:]/g, " ").replace(/\s+/g, " ").trim();
  const c: Contexto = { cfg, hoy, clientes, tk, s, usados: new Set() };

  if (tiene(s, RE.deshacer)) return { tipo: "deshacer" };

  // ¿y si subo la carne un 10 %?
  if (tiene(s, RE.simulacion) && (tiene(s, RE.subir) || tiene(s, RE.bajar) || tiene(s, RE.ponerA))) {
    const items = extraerItems(c);
    if (!items.length) return { tipo: "incompleto", intencion: "simulacion", falta: "producto" };
    const pct = porcentaje(tk);
    let cambio = pct;
    if (cambio === null) {
      // "¿y si pongo el corte a 300?" → precio nuevo
      const nuevo = extraerImporte(c);
      const p = cfg.productos.find((x) => x.id === items[0].productoId)!;
      if (nuevo === null) return { tipo: "incompleto", intencion: "simulacion", falta: "porcentaje" };
      cambio = Math.round(((nuevo - p.precio) / p.precio) * 1000) / 10;
    } else if (tiene(s, RE.bajar) && !tiene(s, RE.subir)) cambio = -cambio;
    return { tipo: "simulacion", productoId: items[0].productoId, cambioPct: cambio };
  }

  const fechaDicha = extraerFecha(tk, hoy);
  fechaDicha?.usados.forEach((k) => c.usados.add(k));
  const fechaMov = fechaDicha?.sentido === "pasado" ? fechaDicha.fecha : hoy;

  // Consultas
  if (tiene(s, RE.pregunta) || tiene(s, RE.ayuda)) {
    if (tiene(s, RE.ayuda) && !tiene(s, /\b(debe|vendi|gaste)\b/)) return { tipo: "consulta", pregunta: "ayuda" };
    if (tiene(s, RE.deudaDe)) {
      const cliente = extraerCliente(c);
      if (cliente) return { tipo: "consulta", pregunta: "deuda_cliente", cliente };
      return { tipo: "consulta", pregunta: "deudores" };
    }
    if (tiene(s, RE.deudores)) return { tipo: "consulta", pregunta: "deudores" };
    if (tiene(s, RE.resumen)) return { tipo: "consulta", pregunta: "resumen" };
    if (tiene(s, RE.gastos)) return { tipo: "consulta", pregunta: "gastos" };
    if (tiene(s, /\b(cuanto|como)\b.*\b(vendi|hice|gane|entro|llevo|facture|caja|vendimos|hicimos)\b|\bcaja\b/)) {
      return { tipo: "consulta", pregunta: tiene(s, RE.semana) ? "caja_semana" : "caja_hoy" };
    }
  }

  const esCobro = tiene(s, RE.cobro) || tiene(crudo.toLowerCase(), RE.cobroAcento) || tiene(s, RE.leCobre);
  const fiadoFuerte = tiene(s, RE.fiadoFuerte) && !tiene(s, /\bme (dejo|dio)\b.*\ba cuenta\b/);
  const esGasto = tiene(s, RE.gasto);
  const esVenta = tiene(s, RE.venta);

  // Dos operaciones en una frase ("vendí tres panes y le fié uno a Marta"): mejor pedirlas por separado que anotar mal.
  if (fiadoFuerte && /\b(vendi|vendimos|cobre)\b/.test(s) && /\b(fie|fiamos|fiado|fiada|fiao)\b/.test(s)) {
    return { tipo: "incompleto", intencion: "venta", falta: "separar" };
  }

  // Cobro de fiado (antes que gasto: "me pagó" no es "pagué").
  if (esCobro && !fiadoFuerte) {
    const cliente = extraerCliente(c);
    const metodo = extraerMetodo(cfg, s);
    if (!cliente && !esVenta) return { tipo: "incompleto", intencion: "cobro", falta: "cliente" };
    if (cliente) {
      let importe: ImporteCobro = "todo";
      if (tiene(s, /\bla mitad\b/)) importe = { fraccion: 0.5 };
      else {
        const n = extraerImporte(c);
        if (n !== null && n > 0) importe = n;
      }
      return { tipo: "cobro", cliente, importe, fecha: fechaMov, metodo };
    }
  }

  // Fiado
  if (fiadoFuerte || (tiene(s, RE.fiadoDebil) && !esVenta && !esGasto)) {
    const items = extraerItems(c);
    const cliente = extraerCliente(c);
    const explicito = extraerImporte(c);
    const importe = explicito ?? items.reduce((a, x) => a + x.importe, 0);
    if (!cliente && (fiadoFuerte || cliente !== null)) {
      if (!fiadoFuerte) return { tipo: "desconocido" };
      return { tipo: "incompleto", intencion: "fiado", falta: "cliente" };
    }
    if (cliente) {
      if (!importe) return { tipo: "incompleto", intencion: "fiado", falta: "importe" };
      const vence = fechaDicha && fechaDicha.sentido !== "pasado" ? fechaDicha.fecha : null;
      return {
        tipo: "fiado",
        cliente,
        importe: redondear(cfg, importe),
        items,
        fecha: fechaMov,
        vence: vence === hoy && !tiene(s, /\bhoy\b.*\b(paga|pagara|trae)\b/) ? null : vence,
        concepto: items.length ? conceptoItems(items, cfg) : "Fiado",
      };
    }
  }

  // Gasto
  if (esGasto && !(esVenta && /\b(cobre|vendi|vendimos)\b/.test(s) && !/\b(pague|gaste|compre)\b/.test(s))) {
    const cat = categoriaGasto(c);
    extraerItems(c); // descarta cantidades de productos ("compré 10 kilos de carne por 60 lucas")
    const importe = extraerImporte(c);
    if (!importe) return { tipo: "incompleto", intencion: "gasto", falta: "importe" };
    return { tipo: "gasto", importe: redondear(cfg, importe), categoriaId: cat.id, fecha: fechaMov, concepto: cat.concepto, metodo: extraerMetodo(cfg, s) };
  }

  // Venta (verbo de venta o solo productos: "tres cortes y un tinte")
  const items = extraerItems(c);
  if (esVenta || items.length) {
    const explicito = extraerImporte(c);
    const importe = explicito ?? items.reduce((a, x) => a + x.importe, 0);
    if (!importe) return { tipo: "incompleto", intencion: "venta", falta: "importe" };
    return {
      tipo: "venta",
      importe: redondear(cfg, importe),
      items,
      fecha: fechaMov,
      concepto: items.length ? conceptoItems(items, cfg) : "Venta",
      metodo: extraerMetodo(cfg, s),
    };
  }

  return { tipo: "desconocido" };
}
