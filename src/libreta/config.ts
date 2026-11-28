/**
 * Configuración del negocio. Es lo ÚNICO que cambia entre un cliente y otro:
 * moneda, impuestos, métodos de pago, rubro, productos con precio, categorías
 * de gasto y clientes habituales. El motor (parser, libreta, recordatorios,
 * resumen y simulador) se reutiliza tal cual.
 *
 * Incluye tres negocios ficticios para la demo: un almacén en Argentina,
 * una peluquería en México y un bar en España.
 */

export type Pais = "AR" | "MX" | "ES" | "BR" | "CO";

/** Métodos con los que se puede generar un enlace o dato de cobro. En la demo todos son simulados. */
export type MetodoPagoId = "mercadopago" | "pix" | "nequi" | "spei" | "bizum" | "transferencia" | "efectivo" | "tarjeta";

export type MetodoPago = {
  id: MetodoPagoId;
  /** Nombre que ve el cliente final. */
  nombre: string;
  /** true si permite enviar un enlace o dato de cobro en el recordatorio. */
  cobroRemoto: boolean;
  /** Dato de cobro de ejemplo (alias, CLABE, número…). Siempre ficticio en la demo. */
  dato?: string;
};

export type Unidad = "kg" | "litro" | "unidad" | "docena" | "servicio" | "porcion";

export type Producto = {
  id: string;
  nombre: string;
  /** Formas en que el dueño lo nombra al hablar (singular y plural). Se comparan sin tildes ni mayúsculas. */
  sinonimos: string[];
  unidad: Unidad;
  /** Precio de venta por unidad, impuestos incluidos, en moneda local. */
  precio: number;
  /** Costo por unidad sin impuestos (para el simulador de precios). */
  costo: number;
};

export type CategoriaGasto = {
  id: string;
  nombre: string;
  /** Palabras que hacen que un gasto caiga en esta categoría. */
  palabras: string[];
};

export type ClienteHabitual = {
  id: string;
  nombre: string;
  /** Teléfono ficticio en la demo. */
  telefono: string;
  /** Cómo lo nombra el dueño ("doña Marta", "Marta"). */
  alias: string[];
};

export type ConfigNegocio = {
  slug: string;
  nombre: string;
  rubro: string;
  pais: Pais;
  ciudad: string;
  /** Nombre de pila del dueño, para el saludo del resumen. */
  dueno: string;
  locale: string;
  moneda: string;
  zonaHoraria: string;
  impuesto: { nombre: string; porcentaje: number; incluidoEnPrecio: boolean };
  /** El primero con cobroRemoto es el que se usa en los recordatorios. */
  metodosPago: MetodoPago[];
  productos: Producto[];
  categoriasGasto: CategoriaGasto[];
  clientes: ClienteHabitual[];
  recordatorios: {
    /** Días mínimos entre dos recordatorios a la misma persona (para no ser insistentes). */
    diasEntreRecordatorios: number;
    /** Tope de recordatorios que se preparan al día. Siempre se envían uno a uno y a mano. */
    maxPorDia: number;
  };
  /**
   * Elasticidad precio estimada para el simulador: cuánto cambian las unidades
   * vendidas (%) por cada 1 % de cambio de precio. -0,8 = si subes un 10 %, vendes un 8 % menos.
   * Es una suposición editable, no un dato medido.
   */
  elasticidadPrecio: number;
  /** Frases de ejemplo que se muestran al dueño (en neutro: las ve en la interfaz). */
  ejemplos: string[];
  /** Paleta del negocio en la interfaz. */
  color: string;
};

/** Categorías comunes a cualquier pequeño negocio; cada negocio puede añadir palabras propias. */
const categoriasBase = (extra: Partial<Record<string, string[]>> = {}): CategoriaGasto[] => {
  const base: CategoriaGasto[] = [
    { id: "mercaderia", nombre: "Mercadería e insumos", palabras: ["mercaderia", "proveedor", "insumos", "stock", "reponer", "distribuidor", "mayorista"] },
    { id: "servicios", nombre: "Luz, agua e internet", palabras: ["luz", "agua", "gas", "internet", "telefono", "celular", "electricidad", "wifi"] },
    { id: "alquiler", nombre: "Alquiler", palabras: ["alquiler", "renta", "arriendo", "local"] },
    { id: "sueldos", nombre: "Sueldos", palabras: ["sueldo", "sueldos", "empleado", "empleada", "ayudante", "nomina", "salario", "quincena"] },
    { id: "impuestos", nombre: "Impuestos", palabras: ["impuesto", "impuestos", "monotributo", "autonomos", "sat", "arca", "afip", "hacienda", "iva", "tasa"] },
    { id: "transporte", nombre: "Transporte", palabras: ["nafta", "gasolina", "combustible", "flete", "taxi", "envio", "pasaje"] },
    { id: "mantenimiento", nombre: "Mantenimiento", palabras: ["arreglo", "reparacion", "plomero", "fontanero", "electricista", "pintura", "limpieza"] },
    { id: "otros", nombre: "Otros", palabras: [] },
  ];
  return base.map((c) => ({ ...c, palabras: [...c.palabras, ...(extra[c.id] ?? [])] }));
};

export const almacenRosa: ConfigNegocio = {
  slug: "almacen-rosa",
  nombre: "Almacén La Esquina de Rosa",
  rubro: "Almacén de barrio",
  pais: "AR",
  ciudad: "Rosario",
  dueno: "Rosa",
  locale: "es-AR",
  moneda: "ARS",
  zonaHoraria: "America/Argentina/Cordoba",
  impuesto: { nombre: "IVA", porcentaje: 21, incluidoEnPrecio: true },
  metodosPago: [
    { id: "mercadopago", nombre: "Mercado Pago", cobroRemoto: true },
    { id: "transferencia", nombre: "Transferencia", cobroRemoto: true, dato: "alias ESQUINA.ROSA.DEMO" },
    { id: "efectivo", nombre: "Efectivo", cobroRemoto: false },
  ],
  productos: [
    { id: "carne", nombre: "Carne picada", sinonimos: ["carne", "carne picada", "picada"], unidad: "kg", precio: 9800, costo: 6400 },
    { id: "pan", nombre: "Pan", sinonimos: ["pan", "panes", "flautita", "flautitas"], unidad: "kg", precio: 2600, costo: 1500 },
    { id: "leche", nombre: "Leche", sinonimos: ["leche", "leches", "sachet de leche"], unidad: "litro", precio: 1450, costo: 980 },
    { id: "yerba", nombre: "Yerba (1 kg)", sinonimos: ["yerba", "yerbas", "paquete de yerba"], unidad: "unidad", precio: 4800, costo: 3300 },
    { id: "huevos", nombre: "Huevos (docena)", sinonimos: ["huevos", "huevo", "docena de huevos", "maple"], unidad: "docena", precio: 3900, costo: 2700 },
    { id: "queso", nombre: "Queso cremoso", sinonimos: ["queso", "quesos", "cremoso"], unidad: "kg", precio: 11500, costo: 7900 },
  ],
  categoriasGasto: categoriasBase({ mercaderia: ["carne", "frigorifico", "pan", "panaderia", "lacteos", "yerba", "queso"] }),
  clientes: [
    { id: "marta", nombre: "Marta Giménez", telefono: "+54 9 341 000-0101", alias: ["doña marta", "marta", "marta gimenez", "la señora marta"] },
    { id: "carlos", nombre: "Carlos Benítez", telefono: "+54 9 341 000-0102", alias: ["don carlos", "carlos", "carlitos"] },
    { id: "julian", nombre: "Julián Ferreyra", telefono: "+54 9 341 000-0103", alias: ["julian", "el chico del 3b", "julian del 3b"] },
  ],
  recordatorios: { diasEntreRecordatorios: 3, maxPorDia: 15 },
  elasticidadPrecio: -0.7,
  ejemplos: [
    "le fié dos kilos de carne a doña Marta, me paga el viernes",
    "vendí tres kilos de carne y una yerba",
    "pagué la luz, quince mil",
    "don Carlos me pagó la mitad",
    "¿quién me debe?",
    "¿y si subo la carne un 10 %?",
  ],
  color: "#2f5d8a",
};

export const esteticaLupita: ConfigNegocio = {
  slug: "estetica-lupita",
  nombre: "Estética Lupita",
  rubro: "Peluquería y estética",
  pais: "MX",
  ciudad: "Guadalajara",
  dueno: "Lupita",
  locale: "es-MX",
  moneda: "MXN",
  zonaHoraria: "America/Mexico_City",
  impuesto: { nombre: "IVA", porcentaje: 16, incluidoEnPrecio: true },
  metodosPago: [
    { id: "spei", nombre: "Transferencia SPEI", cobroRemoto: true, dato: "CLABE 000 000 0000000000 0 (demo)" },
    { id: "mercadopago", nombre: "Mercado Pago", cobroRemoto: true },
    { id: "efectivo", nombre: "Efectivo", cobroRemoto: false },
  ],
  productos: [
    { id: "corte", nombre: "Corte de cabello", sinonimos: ["corte", "cortes", "corte de cabello", "corte de pelo"], unidad: "servicio", precio: 250, costo: 60 },
    { id: "tinte", nombre: "Tinte", sinonimos: ["tinte", "tintes", "color", "coloracion"], unidad: "servicio", precio: 900, costo: 320 },
    { id: "peinado", nombre: "Peinado", sinonimos: ["peinado", "peinados"], unidad: "servicio", precio: 450, costo: 90 },
    { id: "barba", nombre: "Arreglo de barba", sinonimos: ["barba", "barbas", "arreglo de barba"], unidad: "servicio", precio: 150, costo: 30 },
    { id: "unas", nombre: "Uñas", sinonimos: ["unas", "manicure", "manicura", "pedicure"], unidad: "servicio", precio: 380, costo: 110 },
  ],
  categoriasGasto: categoriasBase({ mercaderia: ["tintes", "shampoo", "champu", "productos", "esmaltes", "navajas"] }),
  clientes: [
    { id: "carmen", nombre: "Carmen Ruiz", telefono: "+52 33 0000 0201", alias: ["carmen", "doña carmen", "carmen ruiz"] },
    { id: "rocio", nombre: "Rocío Hernández", telefono: "+52 33 0000 0202", alias: ["rocio", "la señora rocio", "rocio hernandez"] },
    { id: "paty", nombre: "Patricia Lozano", telefono: "+52 33 0000 0203", alias: ["paty", "pati", "patricia"] },
  ],
  recordatorios: { diasEntreRecordatorios: 4, maxPorDia: 10 },
  elasticidadPrecio: -0.5,
  ejemplos: [
    "hoy hice tres cortes y un tinte",
    "Paty me quedó a deber un peinado, me paga la otra semana",
    "pagué la renta, seis mil pesos",
    "Carmen me pagó por transferencia",
    "¿cuánto vendí esta semana?",
    "¿y si pongo el corte a 300?",
  ],
  color: "#9b3d6b",
};

export const barElPuerto: ConfigNegocio = {
  slug: "bar-el-puerto",
  nombre: "Bar El Puerto",
  rubro: "Bar y cafetería",
  pais: "ES",
  ciudad: "Vigo",
  dueno: "Xosé",
  locale: "es-ES",
  moneda: "EUR",
  zonaHoraria: "Europe/Madrid",
  impuesto: { nombre: "IVA", porcentaje: 10, incluidoEnPrecio: true },
  metodosPago: [
    { id: "bizum", nombre: "Bizum", cobroRemoto: true, dato: "600 000 000 (demo)" },
    { id: "tarjeta", nombre: "Tarjeta", cobroRemoto: false },
    { id: "efectivo", nombre: "Efectivo", cobroRemoto: false },
  ],
  productos: [
    { id: "cana", nombre: "Caña", sinonimos: ["cana", "canas", "cerveza", "cervezas", "tercio", "tercios"], unidad: "unidad", precio: 2.2, costo: 0.6 },
    { id: "cafe", nombre: "Café", sinonimos: ["cafe", "cafes", "cortado", "cortados", "cafe con leche"], unidad: "unidad", precio: 1.5, costo: 0.3 },
    { id: "vino", nombre: "Vino de la casa", sinonimos: ["vino", "vinos", "albarino", "ribeiro"], unidad: "unidad", precio: 2.5, costo: 0.7 },
    { id: "pulpo", nombre: "Ración de pulpo", sinonimos: ["pulpo", "racion de pulpo", "raciones de pulpo"], unidad: "porcion", precio: 14, costo: 5.5 },
    { id: "menu", nombre: "Menú del día", sinonimos: ["menu", "menus", "menu del dia", "menus del dia"], unidad: "unidad", precio: 13, costo: 5 },
  ],
  categoriasGasto: categoriasBase({ mercaderia: ["cerveza", "barril", "barriles", "pulpo", "pescado", "vino", "cafe"], impuestos: ["cuota de autonomos", "seguridad social"] }),
  clientes: [
    { id: "manolo", nombre: "Manolo Pereira", telefono: "+34 600 000 301", alias: ["manolo", "don manolo", "manolo pereira"] },
    { id: "pili", nombre: "Pili Otero", telefono: "+34 600 000 302", alias: ["pili", "pilar", "pili otero"] },
    { id: "anxo", nombre: "Anxo Iglesias", telefono: "+34 600 000 303", alias: ["anxo", "el del taller", "anxo el del taller"] },
  ],
  recordatorios: { diasEntreRecordatorios: 3, maxPorDia: 10 },
  elasticidadPrecio: -0.9,
  ejemplos: [
    "apúntale a Manolo dos cañas y un pulpo, me lo paga mañana",
    "hoy vendí doce menús",
    "pagué la cuota de autónomos, 300 euros",
    "Pili me hizo un Bizum de 20 euros",
    "¿quién me debe?",
    "¿y si subo el café un 10 %?",
  ],
  color: "#1f6b5c",
};

export const negocios: ConfigNegocio[] = [almacenRosa, esteticaLupita, barElPuerto];

export function negocioPorSlug(slug: string): ConfigNegocio | undefined {
  return negocios.find((n) => n.slug === slug);
}

/** Método que se usa para el enlace de cobro de los recordatorios. */
export function metodoCobro(cfg: ConfigNegocio): MetodoPago | undefined {
  return cfg.metodosPago.find((m) => m.cobroRemoto);
}
