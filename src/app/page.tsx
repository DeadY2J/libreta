import { negocios } from "@/libreta/config";

// Página provisional de la parte 1: la interfaz completa llega en la parte 3.
export default function Inicio() {
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-bold">Libreta</h1>
      <p className="mt-2 text-tinta-suave">Tu socio contable por notas de voz. Negocios demo:</p>
      <ul className="mt-4 list-disc pl-6">
        {negocios.map((n) => (
          <li key={n.slug}>
            {n.nombre} · {n.rubro} · {n.ciudad} ({n.moneda})
          </li>
        ))}
      </ul>
    </main>
  );
}
