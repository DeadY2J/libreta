/**
 * La libreta: estado y reglas puras. Cada función que cambia algo devuelve un
 * estado NUEVO (no muta el recibido), para que la interfaz pueda guardarlo y
 * deshacer sin sorpresas.
 *
 * Reglas:
 *  - Caja = ventas + cobros de fiados − gastos. El fiado no entra en caja hasta que se cobra.
 *  - Un cobro se descuenta de los fiados del cliente, del más antiguo al más nuevo.
 *  - Un cobro sin importe salda toda la deuda; "la mitad" cobra la mitad del saldo.
 *  - Si alguien paga de más, el sobrante entra en caja y se informa.
 */
import type { ConfigNegocio } from "./config";
import { lunesDe, sumarDias } from "./texto/fechas";
import { normalizar } from "./texto/normalizar";
import type { Cliente, Estado, Fiado, ImporteCobro, Interpretacion, Item, Movimiento, RefCliente } from "./tipos";

export class ErrorLibreta extends Error {}

export function redondear(cfg: ConfigNegocio, n: number): number {
  return cfg.moneda === "ARS" ? Math.round(n) : Math.round(n * 100) / 100;
}

export function formatoDinero(cfg: ConfigNegocio, n: number): string {
  const decimales = cfg.moneda === "ARS" || Number.isInteger(n) ? 0 : 2;
  return new Intl.NumberFormat(cfg.locale, { style: "currency", currency: cfg.moneda, minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(n);
}

export function crearEstado(cfg: ConfigNegocio): Estado {
  return {
    version: 1,
    negocio: cfg.slug,
    clientes: cfg.clientes.map(({ id, nombre, telefono, alias }) => ({ id, nombre, telefono, alias: [...alias] })),
    movimientos: [],
    fiados: [],
    recordatorios: [],
    secuencia: 0,
  };
}

const clonar = (e: Estado): Estado => structuredClone(e);
const nuevoId = (e: Estado, prefijo: string) => `${prefijo}_${++e.secuencia}`;

/** Busca el cliente por id o por nombre; si no existe, lo crea. Muta el estado (clonado) recibido. */
function resolverCliente(e: Estado, ref: RefCliente): Cliente {
  if (ref.id) {
    const c = e.clientes.find((x) => x.id === ref.id);
    if (c) return c;
  }
  const n = normalizar(ref.nombre);
  const existente = e.clientes.find((x) => normalizar(x.nombre) === n || x.alias.some((a) => normalizar(a) === n));
  if (existente) return existente;
  const nombre = ref.nombre.trim().slice(0, 60);
  if (!nombre) throw new ErrorLibreta("Falta el nombre del cliente.");
  const cliente: Cliente = { id: nuevoId(e, "cli"), nombre, alias: [n] };
  e.clientes.push(cliente);
  return cliente;
}

export function buscarCliente(e: Estado, ref: RefCliente): Cliente | undefined {
  if (ref.id) return e.clientes.find((x) => x.id === ref.id);
  const n = normalizar(ref.nombre);
  return e.clientes.find((x) => normalizar(x.nombre) === n || x.alias.some((a) => normalizar(a) === n));
}

export const saldoFiado = (f: Fiado) => Math.max(0, f.importe - f.pagado);

export function fiadosPendientes(e: Estado, clienteId?: string): Fiado[] {
  return e.fiados
    .filter((f) => saldoFiado(f) > 0 && (!clienteId || f.clienteId === clienteId))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id));
}

export function saldoCliente(e: Estado, clienteId: string): number {
  return fiadosPendientes(e, clienteId).reduce((a, f) => a + saldoFiado(f), 0);
}

export type Efecto =
  | { tipo: "venta" | "gasto"; movimiento: Movimiento }
  | { tipo: "fiado"; movimiento: Movimiento; fiado: Fiado; cliente: Cliente; saldo: number }
  | { tipo: "cobro"; movimiento: Movimiento; cliente: Cliente; saldo: number; sobrante: number }
  | { tipo: "deshecho"; movimiento: Movimiento };

type Registrable = Extract<Interpretacion, { tipo: "venta" | "gasto" | "fiado" | "cobro" }>;

function validarImporte(n: number) {
  if (!Number.isFinite(n) || n <= 0) throw new ErrorLibreta("El importe tiene que ser mayor que cero.");
  if (n > 1_000_000_000) throw new ErrorLibreta("El importe es demasiado alto; revísalo.");
}

/** Anota una venta, gasto, fiado o cobro. Devuelve el estado nuevo y qué pasó. */
export function registrar(estado: Estado, cfg: ConfigNegocio, i: Registrable, opciones: { texto?: string; ahora?: number } = {}): { estado: Estado; efecto: Efecto } {
  const e = clonar(estado);
  const base = { fecha: i.fecha, texto: opciones.texto?.slice(0, 500), creadoEn: opciones.ahora ?? Date.now() };

  if (i.tipo === "venta" || i.tipo === "gasto") {
    validarImporte(i.importe);
    const mov: Movimiento = {
      ...base,
      id: nuevoId(e, "mov"),
      tipo: i.tipo,
      importe: redondear(cfg, i.importe),
      concepto: i.concepto,
      items: i.tipo === "venta" && i.items.length ? i.items : undefined,
      categoriaId: i.tipo === "gasto" ? i.categoriaId : undefined,
      metodo: i.metodo,
    };
    e.movimientos.push(mov);
    return { estado: e, efecto: { tipo: i.tipo, movimiento: mov } };
  }

  if (i.tipo === "fiado") {
    validarImporte(i.importe);
    const cliente = resolverCliente(e, i.cliente);
    const mov: Movimiento = { ...base, id: nuevoId(e, "mov"), tipo: "fiado", importe: redondear(cfg, i.importe), concepto: i.concepto, clienteId: cliente.id, items: i.items.length ? i.items : undefined };
    const fiado: Fiado = { id: nuevoId(e, "fia"), clienteId: cliente.id, movimientoId: mov.id, fecha: i.fecha, vence: i.vence, importe: mov.importe, pagado: 0, concepto: i.concepto };
    e.movimientos.push(mov);
    e.fiados.push(fiado);
    return { estado: e, efecto: { tipo: "fiado", movimiento: mov, fiado, cliente, saldo: saldoCliente(e, cliente.id) } };
  }

  // Cobro de fiado
  const cliente = buscarCliente(e, i.cliente);
  if (!cliente) throw new ErrorLibreta(`No tengo a ${i.cliente.nombre} en la libreta.`);
  const deuda = saldoCliente(e, cliente.id);
  if (deuda <= 0) throw new ErrorLibreta(`${cliente.nombre} no tiene nada pendiente.`);
  const importe = importeCobro(cfg, i.importe, deuda);
  validarImporte(importe);
  let resto = importe;
  const aplicado: { fiadoId: string; importe: number }[] = [];
  for (const f of fiadosPendientes(e, cliente.id)) {
    if (resto <= 0) break;
    const parte = Math.min(resto, saldoFiado(f));
    f.pagado = redondear(cfg, f.pagado + parte);
    resto = redondear(cfg, resto - parte);
    aplicado.push({ fiadoId: f.id, importe: parte });
  }
  const mov: Movimiento = { ...base, id: nuevoId(e, "mov"), tipo: "cobro", importe, concepto: `Cobro de fiado · ${cliente.nombre}`, clienteId: cliente.id, aplicado, metodo: i.metodo };
  e.movimientos.push(mov);
  return { estado: e, efecto: { tipo: "cobro", movimiento: mov, cliente, saldo: saldoCliente(e, cliente.id), sobrante: resto } };
}

export function importeCobro(cfg: ConfigNegocio, pedido: ImporteCobro, deuda: number): number {
  if (pedido === "todo") return deuda;
  if (typeof pedido === "object") return redondear(cfg, deuda * pedido.fraccion);
  return redondear(cfg, pedido);
}

/** Cobro que llega desde la página de pago (de prueba): salda el importe indicado del cliente. */
export function registrarPagoRecibido(estado: Estado, cfg: ConfigNegocio, clienteId: string, importe: number, fecha: string, metodo?: Movimiento["metodo"]) {
  const c = estado.clientes.find((x) => x.id === clienteId);
  if (!c) throw new ErrorLibreta("Cliente desconocido.");
  return registrar(estado, cfg, { tipo: "cobro", cliente: { id: c.id, nombre: c.nombre }, importe: Math.min(importe, saldoCliente(estado, clienteId)), fecha, metodo });
}

/** Deshace el último movimiento (y, si era un fiado o un cobro, sus efectos en la deuda). */
export function deshacerUltimo(estado: Estado): { estado: Estado; efecto: Efecto } {
  const e = clonar(estado);
  const mov = e.movimientos.pop();
  if (!mov) throw new ErrorLibreta("No hay nada que deshacer.");
  if (mov.tipo === "fiado") {
    const f = e.fiados.find((x) => x.movimientoId === mov.id);
    if (f && f.pagado > 0) {
      e.movimientos.push(mov);
      throw new ErrorLibreta("Ese fiado ya tiene pagos; deshaz primero el cobro.");
    }
    e.fiados = e.fiados.filter((x) => x.movimientoId !== mov.id);
  }
  if (mov.tipo === "cobro") {
    for (const a of mov.aplicado ?? []) {
      const f = e.fiados.find((x) => x.id === a.fiadoId);
      if (f) f.pagado = Math.max(0, f.pagado - a.importe);
    }
  }
  return { estado: e, efecto: { tipo: "deshecho", movimiento: mov } };
}

// ── Consultas ──────────────────────────────────────────────────────────────

export type Caja = { ventas: number; cobros: number; gastos: number; neto: number; fiadoNuevo: number; cantidadVentas: number };

/** Caja entre dos fechas, ambas incluidas. */
export function caja(e: Estado, cfg: ConfigNegocio, desde: string, hasta: string): Caja {
  const r: Caja = { ventas: 0, cobros: 0, gastos: 0, neto: 0, fiadoNuevo: 0, cantidadVentas: 0 };
  for (const m of e.movimientos) {
    if (m.fecha < desde || m.fecha > hasta) continue;
    if (m.tipo === "venta") {
      r.ventas += m.importe;
      r.cantidadVentas++;
    } else if (m.tipo === "cobro") r.cobros += m.importe;
    else if (m.tipo === "gasto") r.gastos += m.importe;
    else r.fiadoNuevo += m.importe;
  }
  for (const k of ["ventas", "cobros", "gastos", "fiadoNuevo"] as const) r[k] = redondear(cfg, r[k]);
  r.neto = redondear(cfg, r.ventas + r.cobros - r.gastos);
  return r;
}

export function semanaDe(hoy: string): { desde: string; hasta: string } {
  return { desde: lunesDe(hoy), hasta: hoy };
}

export function gastosPorCategoria(e: Estado, cfg: ConfigNegocio, desde: string, hasta: string) {
  const totales = new Map<string, number>();
  for (const m of e.movimientos) {
    if (m.tipo !== "gasto" || m.fecha < desde || m.fecha > hasta) continue;
    const id = m.categoriaId ?? "otros";
    totales.set(id, (totales.get(id) ?? 0) + m.importe);
  }
  return [...totales.entries()]
    .map(([id, total]) => ({ id, nombre: cfg.categoriasGasto.find((c) => c.id === id)?.nombre ?? "Otros", total: redondear(cfg, total) }))
    .sort((a, b) => b.total - a.total);
}

export type Deudor = { cliente: Cliente; saldo: number; fiados: Fiado[]; vence: string | null; vencido: boolean };

/** Quién debe, de mayor a menor saldo. `vence` es la fecha acordada más próxima. */
export function deudores(e: Estado, hoy: string): Deudor[] {
  return e.clientes
    .map((cliente) => {
      const fiados = fiadosPendientes(e, cliente.id);
      const saldo = fiados.reduce((a, f) => a + saldoFiado(f), 0);
      const fechas = fiados.map((f) => f.vence).filter((v): v is string => !!v).sort();
      return { cliente, saldo, fiados, vence: fechas[0] ?? null, vencido: !!fechas[0] && fechas[0] <= hoy };
    })
    .filter((d) => d.saldo > 0)
    .sort((a, b) => b.saldo - a.saldo);
}

/** Unidades vendidas de cada producto en un rango (para el simulador y el resumen). */
export function unidadesVendidas(e: Estado, desde: string, hasta: string): Map<string, { cantidad: number; importe: number }> {
  const r = new Map<string, { cantidad: number; importe: number }>();
  for (const m of e.movimientos) {
    if ((m.tipo !== "venta" && m.tipo !== "fiado") || m.fecha < desde || m.fecha > hasta) continue;
    for (const it of m.items ?? ([] as Item[])) {
      const x = r.get(it.productoId) ?? { cantidad: 0, importe: 0 };
      x.cantidad += it.cantidad;
      x.importe += it.importe;
      r.set(it.productoId, x);
    }
  }
  return r;
}

export function rangoDias(hoy: string, dias: number) {
  return { desde: sumarDias(hoy, -(dias - 1)), hasta: hoy };
}
