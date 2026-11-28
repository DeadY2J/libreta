import type { MetodoPagoId } from "./config";

export type Cliente = { id: string; nombre: string; telefono?: string; alias: string[] };

export type Item = { productoId: string; nombre: string; cantidad: number; importe: number };

/** Referencia a un cliente tal como salió de la frase: id si ya existe, o un nombre nuevo. */
export type RefCliente = { id?: string; nombre: string };

export type ImporteCobro = number | "todo" | { fraccion: number };

export type Pregunta = "deudores" | "deuda_cliente" | "caja_hoy" | "caja_semana" | "gastos" | "resumen" | "ayuda";

/** Resultado del intérprete (reglas o LLM): siempre esta forma, validada antes de tocar la libreta. */
export type Interpretacion =
  | { tipo: "venta"; importe: number; items: Item[]; fecha: string; concepto: string; metodo?: MetodoPagoId }
  | { tipo: "gasto"; importe: number; categoriaId: string; fecha: string; concepto: string; metodo?: MetodoPagoId }
  | { tipo: "fiado"; cliente: RefCliente; importe: number; items: Item[]; fecha: string; vence: string | null; concepto: string }
  | { tipo: "cobro"; cliente: RefCliente; importe: ImporteCobro; fecha: string; metodo?: MetodoPagoId }
  | { tipo: "consulta"; pregunta: Pregunta; cliente?: RefCliente }
  | { tipo: "simulacion"; productoId: string; cambioPct: number }
  | { tipo: "deshacer" }
  | { tipo: "incompleto"; intencion: "venta" | "gasto" | "fiado" | "cobro" | "simulacion"; falta: "importe" | "cliente" | "producto" | "porcentaje" | "separar" }
  | { tipo: "desconocido" };

export type TipoMovimiento = "venta" | "gasto" | "fiado" | "cobro";

export type Movimiento = {
  id: string;
  tipo: TipoMovimiento;
  fecha: string;
  importe: number;
  concepto: string;
  categoriaId?: string;
  clienteId?: string;
  items?: Item[];
  metodo?: MetodoPagoId;
  /** En un cobro: cuánto se descontó de cada fiado (para poder deshacerlo). */
  aplicado?: { fiadoId: string; importe: number }[];
  /** Frase original del dueño. */
  texto?: string;
  creadoEn: number;
};

export type Fiado = {
  id: string;
  clienteId: string;
  movimientoId: string;
  fecha: string;
  vence: string | null;
  importe: number;
  pagado: number;
  concepto: string;
};

export type RecordatorioEnviado = { clienteId: string; fecha: string; importe: number };

export type Estado = {
  version: 1;
  negocio: string;
  clientes: Cliente[];
  movimientos: Movimiento[];
  fiados: Fiado[];
  recordatorios: RecordatorioEnviado[];
  secuencia: number;
};
