/**
 * Simulador "¿y si…?" de precios con los datos reales del negocio.
 * Toma las unidades vendidas de las últimas 4 semanas y estima qué pasa con
 * ingresos y margen si cambias el precio de un producto.
 *
 * Honestidad: cuánto deja de comprar la gente al subir el precio (elasticidad)
 * es una SUPOSICIÓN editable en la configuración, no un dato medido. El número
 * más fiable es el punto de equilibrio: cuántas ventas puedes perder antes de
 * ganar menos que ahora, que no depende de esa suposición.
 */
import type { ConfigNegocio } from "./config";
import { formatoDinero, rangoDias, redondear, unidadesVendidas } from "./libreta";
import type { Estado } from "./tipos";

export const DIAS_SIMULACION = 28;

export type Simulacion = {
  productoId: string;
  nombre: string;
  cambioPct: number;
  elasticidad: number;
  precio: number;
  precioNuevo: number;
  unidades: number;
  unidadesNuevas: number;
  ingreso: number;
  ingresoNuevo: number;
  margen: number;
  margenNuevo: number;
  /** Si subes: % máximo de ventas que puedes perder sin ganar menos. Si bajas: % de ventas extra que necesitas. */
  equilibrioPct: number | null;
  sinDatos: boolean;
  texto: string;
};

const pct = (n: number) => `${Math.round(n * 10) / 10}`.replace(".", ",") + " %";

export function simular(e: Estado, cfg: ConfigNegocio, hoy: string, productoId: string, cambioPct: number, elasticidad = cfg.elasticidadPrecio): Simulacion {
  const p = cfg.productos.find((x) => x.id === productoId);
  if (!p) throw new Error(`Producto desconocido: ${productoId}`);
  const cambio = Math.max(-90, Math.min(300, cambioPct));
  const { desde, hasta } = rangoDias(hoy, DIAS_SIMULACION);
  const unidades = unidadesVendidas(e, desde, hasta).get(p.id)?.cantidad ?? 0;
  const factorImpuesto = cfg.impuesto.incluidoEnPrecio ? 1 + cfg.impuesto.porcentaje / 100 : 1;
  const precioNuevo = redondear(cfg, p.precio * (1 + cambio / 100));
  const margenUnit = p.precio / factorImpuesto - p.costo;
  const margenUnitNuevo = precioNuevo / factorImpuesto - p.costo;
  const unidadesNuevas = Math.max(0, unidades * (1 + (elasticidad * cambio) / 100));
  const r = {
    productoId: p.id,
    nombre: p.nombre,
    cambioPct: cambio,
    elasticidad,
    precio: p.precio,
    precioNuevo,
    unidades: Math.round(unidades * 10) / 10,
    unidadesNuevas: Math.round(unidadesNuevas * 10) / 10,
    ingreso: redondear(cfg, unidades * p.precio),
    ingresoNuevo: redondear(cfg, unidadesNuevas * precioNuevo),
    margen: redondear(cfg, unidades * margenUnit),
    margenNuevo: redondear(cfg, unidadesNuevas * margenUnitNuevo),
    equilibrioPct: null as number | null,
    sinDatos: unidades === 0,
  };
  if (margenUnitNuevo > 0 && cambio !== 0) {
    r.equilibrioPct = cambio > 0 ? (1 - margenUnit / margenUnitNuevo) * 100 : (margenUnit / margenUnitNuevo - 1) * 100;
  }

  const verbo = cambio >= 0 ? "subes" : "bajas";
  const cabecera = `Si ${verbo} *${p.nombre.toLowerCase()}* un ${pct(Math.abs(cambio))} (de ${formatoDinero(cfg, p.precio)} a ${formatoDinero(cfg, precioNuevo)}):`;
  let texto: string;
  if (r.sinDatos) {
    texto = `${cabecera}\nTodavía no tengo ventas de este producto en las últimas 4 semanas, así que no puedo estimar el efecto. Cuando anotes algunas ventas, vuelve a preguntarme.`;
  } else if (margenUnitNuevo <= 0) {
    texto = `${cabecera}\nCon ese precio venderías por debajo del costo (${formatoDinero(cfg, p.costo)} sin impuestos): perderías dinero en cada venta.`;
  } else {
    const dif = r.margenNuevo - r.margen;
    const reaccion = `suponiendo que vendes un ${pct(Math.abs(elasticidad * cambio))} ${cambio >= 0 ? "menos" : "más"}`;
    const resultado = dif >= 0 ? `ganarías *${formatoDinero(cfg, dif)} más*` : `ganarías *${formatoDinero(cfg, -dif)} menos*`;
    const equilibrio =
      r.equilibrioPct === null
        ? ""
        : cambio > 0
          ? `\nDato firme: podrías vender hasta un ${pct(r.equilibrioPct)} menos antes de ganar menos que ahora.`
          : `\nDato firme: necesitarías vender un ${pct(r.equilibrioPct)} más solo para ganar lo mismo que ahora.`;
    texto =
      `${cabecera}\nCon tus ventas de las últimas 4 semanas (${r.unidades} ${p.unidad === "kg" ? "kg" : "unidades"}) y ${reaccion}, ${resultado} en 4 semanas ` +
      `(margen de ${formatoDinero(cfg, r.margen)} a ${formatoDinero(cfg, r.margenNuevo)}).${equilibrio}\n` +
      `Cuánto reaccionan tus clientes es una suposición; ajústala si conoces mejor tu clientela.`;
  }
  return { ...r, texto };
}
