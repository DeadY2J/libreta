import type { Metadata } from "next";
import { negocioPorSlug } from "@/libreta/config";
import { ParametrosPago, descripcionPago } from "@/libreta/pagos";
import CheckoutPrueba from "./checkout";

export const metadata: Metadata = { title: "Pago de prueba · Libreta", robots: { index: false, follow: false } };

export default async function PaginaPago({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const crudo = await searchParams;
  const plano = Object.fromEntries(Object.entries(crudo).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const p = ParametrosPago.safeParse(plano);
  const cfg = p.success ? negocioPorSlug(p.data.n) : undefined;
  if (!p.success || !cfg) {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-2xl font-bold">Enlace no válido</h1>
        <p className="mt-2 text-tinta-suave">Este enlace de pago de prueba está incompleto o dañado.</p>
      </main>
    );
  }
  const metodo = cfg.metodosPago.find((m) => m.id === p.data.m);
  return <CheckoutPrueba parametros={p.data} negocio={cfg.nombre} descripcion={descripcionPago(cfg, p.data)} metodo={metodo?.nombre ?? p.data.m} dato={metodo?.dato} />;
}
