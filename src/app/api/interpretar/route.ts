import { z } from "zod";
import { negocioPorSlug } from "@/libreta/config";
import { interpretarConLLM, modeloConfigurado } from "@/libreta/llm";
import { ipDe, limitar } from "@/libreta/seguridad";

const Entrada = z.object({
  negocio: z.string().regex(/^[a-z0-9-]{1,40}$/),
  texto: z.string().trim().min(1).max(500),
  hoy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  clientes: z.array(z.object({ id: z.string().regex(/^[a-z0-9_]{1,40}$/), nombre: z.string().trim().min(1).max(60) })).max(200),
});

/** ¿Hay IA configurada? La interfaz lo consulta para saber si puede pedir ayuda al modelo. */
export async function GET() {
  return Response.json({ disponible: modeloConfigurado() !== null });
}

export async function POST(req: Request) {
  const m = modeloConfigurado();
  if (!m) return Response.json({ error: "Sin IA configurada" }, { status: 404 });
  if (!limitar(`ia:${ipDe(req)}`, 10, 60_000)) return Response.json({ error: "Demasiadas peticiones, espera un momento." }, { status: 429 });
  const datos = Entrada.safeParse(await req.json().catch(() => null));
  if (!datos.success) return Response.json({ error: "Petición inválida" }, { status: 400 });
  const cfg = negocioPorSlug(datos.data.negocio);
  if (!cfg) return Response.json({ error: "Negocio desconocido" }, { status: 400 });
  try {
    const interpretacion = await interpretarConLLM(datos.data.texto, cfg, datos.data.hoy, datos.data.clientes, m.modelo);
    return Response.json({ interpretacion: interpretacion ?? { tipo: "desconocido" } });
  } catch {
    // Nunca se devuelve el error del proveedor (podría incluir detalles de la clave o la cuenta).
    return Response.json({ error: "La IA no respondió" }, { status: 502 });
  }
}
