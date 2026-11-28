# Libreta · tu socio contable por notas de voz

Demo de la **Fábrica** de software para pymes de Latinoamérica y España. El dueño de un almacén, una peluquería o un bar le **habla** a Libreta (o le escribe en un chat tipo WhatsApp) y Libreta:

1. **Entiende** ventas, gastos y fiados: «le fié dos kilos de carne a doña Marta, me paga el viernes».
2. **Lleva la libreta**: caja, gastos por categoría y lista de fiados con fecha.
3. **Ayuda a cobrar**: el día acordado prepara un recordatorio amable, uno por persona, con enlace de pago del país (Mercado Pago, SPEI, Bizum, Pix, Nequi; simulados en la demo). Lo envía el dueño, a mano. Nunca envíos masivos.
4. **Resume la semana** en texto y en audio.
5. **Simula precios**: «¿y si subo la carne un 10 %?» con los datos reales del negocio.

![Libreta](docs/libreta-demo.png)

Funciona **sin ninguna clave**: el intérprete es un parser por reglas, el dictado usa la Web Speech API del navegador y el audio, `speechSynthesis`. Con `ANTHROPIC_API_KEY` (o un gateway compatible con OpenAI) las frases que las reglas no entienden se interpretan con IA.

## Probarlo

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 62 tests
npm run typecheck && npm run build
```

Elige arriba el negocio (🇦🇷 almacén en Rosario, 🇲🇽 peluquería en Guadalajara, 🇪🇸 bar en Vigo) y prueba:

- «le fié dos kilos de carne a doña Marta, me paga el viernes»
- «pagué la luz, quince mil» · «hoy hice tres cortes y un tinte» · «apúntale a Manolo dos cañas»
- «¿quién me debe?» · «resumen» · «¿y si subo la carne un 10 %?» · «borra lo último»
- En **Fiados y cobros**, abre el enlace de pago de prueba de un recordatorio y simula el pago: la libreta se actualiza sola.

## Adaptarlo a un negocio

Todo lo que cambia por cliente está en **`src/libreta/config.ts`**: moneda, impuesto, métodos de pago, rubro, productos con precio y costo, categorías de gasto, clientes habituales, reglas de recordatorio y frases de ejemplo.

## Arquitectura

| Ruta | Qué hace |
|---|---|
| `src/libreta/texto/` | Normalización, números dichos y fechas relativas. |
| `src/libreta/parser.ts` | Frase → `Interpretacion` tipada. Entiende modismos; nunca responde con ellos. |
| `src/libreta/libreta.ts` | Estado inmutable y reglas: caja, gastos, fiados, cobros parciales, deshacer. |
| `src/libreta/recordatorios.ts`, `pagos.ts` | Recordatorios 1:1 y enlaces de cobro por país (simulados). |
| `src/libreta/resumen.ts`, `simulador.ts` | Resumen semanal (texto y audio) y «¿y si…?» de precios. |
| `src/libreta/asistente.ts` | Orquesta frase → libreta → respuesta en neutro. |
| `src/libreta/esquema.ts`, `llm.ts` | Validación Zod y la IA opcional (solo servidor). |
| `src/app/` | Interfaz, página de pago de prueba y `/api/interpretar`. |

Documentación del encargo: [`ALCANCE.md`](ALCANCE.md) · [`AUDITORIA.md`](AUDITORIA.md) · [`PRESUPUESTO.md`](PRESUPUESTO.md) · [`PROSPECCION.md`](PROSPECCION.md) · [`STATUS.md`](STATUS.md).

## Avisos
- Datos ficticios. En la demo, lo que anotas se guarda solo en tu navegador.
- Los pagos son **de prueba**: la página lo dice y no cobra nada.
- Los nombres de los métodos de pago se usan solo para indicar el método; esta demo no está afiliada a ninguno.
