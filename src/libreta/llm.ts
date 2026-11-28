/**
 * Intérprete con LLM, OPCIONAL y solo en el servidor. Se usa únicamente cuando
 * el parser por reglas no entiende una frase. Proveedores, por orden:
 *  1. ANTHROPIC_API_KEY            → Claude (ANTHROPIC_MODEL, por defecto claude-haiku-5-5)
 *  2. OPENAI_COMPATIBLE_BASE_URL   → cualquier gateway compatible con OpenAI
 * El modelo no toca la libreta: devuelve una Interpretacion que se valida con
 * Zod y se ajusta a la configuración antes de usarse.
 */
import { anthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, tool, type LanguageModel } from "ai";
import { z } from "zod";
import type { ConfigNegocio } from "./config";
import { EsquemaInterpretacion, validarInterpretacion } from "./esquema";
import { fechaLarga } from "./texto/fechas";
import type { Interpretacion } from "./tipos";

export function modeloConfigurado(): { modelo: LanguageModel; nombre: string } | null {
  if (process.env.ANTHROPIC_API_KEY) {
    const id = process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5";
    return { modelo: anthropic(id), nombre: id };
  }
  if (process.env.OPENAI_COMPATIBLE_BASE_URL) {
    const proveedor = createOpenAICompatible({ name: "gateway", baseURL: process.env.OPENAI_COMPATIBLE_BASE_URL, apiKey: process.env.OPENAI_COMPATIBLE_API_KEY });
    const id = process.env.OPENAI_COMPATIBLE_MODEL ?? "gpt-4o-mini";
    return { modelo: proveedor(id), nombre: id };
  }
  return null;
}

function instrucciones(cfg: ConfigNegocio, hoy: string, clientes: { id: string; nombre: string }[]): string {
  return `Eres el intérprete de Libreta, la libreta contable de ${cfg.nombre} (${cfg.rubro}, ${cfg.ciudad}). Moneda: ${cfg.moneda}.
Recibes una frase del dueño (puede tener modismos de cualquier país: "lucas", "varos", "pavos", "fiao", "me quedó a deber"…) y la conviertes en UNA interpretación con la herramienta "interpretar". No respondes al dueño.
Hoy es ${fechaLarga(hoy)} (${hoy}). Fechas en formato YYYY-MM-DD.
Tipos: venta (vendió algo), gasto (pagó algo del negocio), fiado (alguien se llevó algo y paga después; "vence" = fecha acordada o null), cobro (alguien pagó lo que debía; importe "todo", número o {"fraccion":0.5}), consulta, simulacion (cambio de precio en %), deshacer, desconocido.
Productos (usa estos ids y cantidades; el precio lo pone el sistema): ${cfg.productos.map((p) => `${p.id}=${p.nombre} (${p.unidad})`).join(", ")}.
Categorías de gasto: ${cfg.categoriasGasto.map((c) => c.id).join(", ")}.
Clientes conocidos: ${clientes.slice(0, 100).map((c) => `${c.id}=${c.nombre}`).join(", ") || "ninguno"}. Si es uno nuevo, deja id vacío y pon el nombre.
Si la frase es ambigua o no es sobre el negocio, devuelve {"tipo":"desconocido"}. Nunca inventes importes.`;
}

export async function interpretarConLLM(texto: string, cfg: ConfigNegocio, hoy: string, clientes: { id: string; nombre: string }[], modelo: LanguageModel): Promise<Interpretacion | null> {
  const r = await generateText({
    model: modelo,
    system: instrucciones(cfg, hoy, clientes),
    prompt: texto,
    tools: { interpretar: tool({ description: "Devuelve la interpretación de la frase.", inputSchema: z.object({ interpretacion: EsquemaInterpretacion }) }) },
    toolChoice: { type: "tool", toolName: "interpretar" },
    maxRetries: 1,
  });
  const llamada = r.toolCalls[0];
  if (!llamada) return null;
  const entrada = (llamada as { input?: { interpretacion?: unknown } }).input;
  return validarInterpretacion(entrada?.interpretacion, cfg, hoy);
}
