"use client";

/**
 * Onda de voz dibujada a lápiz mientras el dueño habla. No abre el micrófono por su
 * cuenta (el dictado ya lo usa): sube cuando el navegador detecta voz o llegan palabras
 * nuevas (`energia.current`, de 0 a 1) y cae sola al callar. Con movimiento reducido
 * se queda quieta.
 */
import { useEffect, useRef } from "react";

const BARRAS = 40;

export default function Onda({ energia, etiqueta }: { energia: React.RefObject<number>; etiqueta: string }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const barras = svg.current ? Array.from(svg.current.querySelectorAll("rect")) : [];
    const pintar = (t: number) => {
      const e = Math.max(0.12, energia.current ?? 0);
      barras.forEach((b, i) => {
        // Envolvente con forma de voz: más alta en el centro, con dos ondas que se cruzan.
        const centro = 1 - Math.abs(i - BARRAS / 2) / (BARRAS / 2);
        const v = quieto ? 0.35 + 0.25 * Math.sin(i * 1.7) : (0.55 + 0.45 * Math.sin(t / 140 + i * 0.9) * Math.sin(t / 310 + i * 0.37)) * e;
        const h = Math.max(2, 28 * (0.25 + 0.75 * centro) * Math.abs(v) + 2);
        b.setAttribute("y", String(16 - h / 2));
        b.setAttribute("height", String(h));
      });
    };
    if (quieto) {
      pintar(0);
      return;
    }
    let id = 0;
    const bucle = (t: number) => {
      energia.current = Math.max(0, (energia.current ?? 0) * 0.965);
      pintar(t);
      id = requestAnimationFrame(bucle);
    };
    id = requestAnimationFrame(bucle);
    return () => cancelAnimationFrame(id);
  }, [energia]);

  return (
    <svg ref={svg} viewBox={`0 0 ${BARRAS * 6} 32`} className="h-8 w-full text-margen" role="img" aria-label={etiqueta} preserveAspectRatio="none">
      {Array.from({ length: BARRAS }, (_, i) => (
        <rect key={i} x={i * 6 + 1} y={14} width={3} height={4} rx={1.5} fill="currentColor" opacity={0.55 + 0.45 * ((i * 7) % 5) / 5} />
      ))}
    </svg>
  );
}
