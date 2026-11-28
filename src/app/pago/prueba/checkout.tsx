"use client";

/**
 * Pago de PRUEBA. No cobra dinero real, no pide datos de tarjeta ni de cuenta y
 * no imita el aspecto de ninguna marca. Al simular el pago, actualiza la libreta
 * guardada en este mismo navegador (la de la demo) y deja un aviso para el chat.
 */
import { useEffect, useState } from "react";
import { negocioPorSlug } from "@/libreta/config";
import { formatoDinero, registrarPagoRecibido, saldoCliente } from "@/libreta/libreta";
import type { ParametrosPago } from "@/libreta/pagos";
import { cargarEstado, dejarAviso, guardarEstado, hoyEn, marcarReferencia, referenciaUsada } from "../../almacen-navegador";

type Fase = "listo" | "pagado" | "ya_pagado" | "sin_deuda";

export default function CheckoutPrueba({ parametros, negocio, descripcion, metodo, dato }: { parametros: ParametrosPago; negocio: string; descripcion: string; metodo: string; dato?: string }) {
  const cfg = negocioPorSlug(parametros.n)!;
  const [fase, setFase] = useState<Fase>("listo");
  const [cliente, setCliente] = useState<string | null>(null);

  useEffect(() => {
    const e = cargarEstado(cfg, hoyEn(cfg.zonaHoraria));
    setCliente(e.clientes.find((c) => c.id === parametros.c)?.nombre ?? null);
    if (referenciaUsada(parametros.r)) setFase("ya_pagado");
  }, [cfg, parametros]);

  const pagar = () => {
    const hoy = hoyEn(cfg.zonaHoraria);
    const e = cargarEstado(cfg, hoy);
    if (referenciaUsada(parametros.r)) return setFase("ya_pagado");
    if (saldoCliente(e, parametros.c) <= 0) return setFase("sin_deuda");
    const { estado, efecto } = registrarPagoRecibido(e, cfg, parametros.c, parametros.i, hoy, parametros.m);
    guardarEstado(estado);
    marcarReferencia(parametros.r);
    const nombre = efecto.tipo === "cobro" ? efecto.cliente.nombre : "Tu cliente";
    dejarAviso(cfg.slug, `💰 *${nombre}* pagó *${formatoDinero(cfg, efecto.movimiento.importe)}* con el enlace de prueba (${metodo}). Ya lo desconté de lo que debía.`);
    setFase("pagado");
  };

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <div role="note" className="rounded-xl border-2 border-dashed border-margen bg-margen-claro p-3 text-center font-bold uppercase tracking-wide text-margen">
        Pago de prueba · no se cobra dinero real
      </div>
      <section className="mt-6 rounded-2xl border border-renglon bg-white p-5 shadow-sm">
        <p className="text-sm text-tinta-suave">Pagar a</p>
        <h1 className="text-2xl font-bold">{negocio}</h1>
        {cliente && <p className="mt-1 text-sm text-tinta-suave">Cliente: {cliente}</p>}
        <p className="cifra mt-4 text-4xl font-bold">{formatoDinero(cfg, parametros.i)}</p>
        <p className="mt-1 text-sm text-tinta-suave">{descripcion}</p>
        <dl className="mt-4 space-y-1 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-tinta-suave">Método (simulado)</dt>
            <dd className="font-semibold">{metodo}</dd>
          </div>
          {dato && (
            <div className="flex justify-between gap-2">
              <dt className="text-tinta-suave">Dato de cobro</dt>
              <dd>{dato}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="text-tinta-suave">Referencia</dt>
            <dd className="break-all">{parametros.r}</dd>
          </div>
        </dl>
        {fase === "listo" && (
          <button onClick={pagar} className="mt-6 w-full rounded-full bg-tinta py-3 font-semibold text-hoja">
            Simular pago
          </button>
        )}
        {fase === "pagado" && <p className="mt-6 rounded-lg bg-caja-claro p-3 text-center font-semibold text-caja" role="status">Pago simulado ✓ La libreta ya se actualizó. Puedes volver a la otra pestaña.</p>}
        {fase === "ya_pagado" && <p className="mt-6 rounded-lg bg-hoja p-3 text-center text-sm">Este enlace ya se usó.</p>}
        {fase === "sin_deuda" && <p className="mt-6 rounded-lg bg-hoja p-3 text-center text-sm">No queda nada pendiente para esta persona.</p>}
        <p className="mt-4 text-xs text-tinta-suave">
          Esta página es una simulación de la demo de Libreta. En un negocio real, aquí se abriría el cobro del método elegido. No escribas datos de tarjeta ni de cuenta en ningún sitio de esta demo.
        </p>
      </section>
    </main>
  );
}
