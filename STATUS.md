# STATUS · Libreta

Última actualización: 28/11/2026.

## Estado
**MVP terminado en modo demo** (sin claves), en 4 PR apilados sin fusionar:

| PR | Parte | Estado |
|---|---|---|
| #1 | Alcance, base del proyecto, CI, configuración de 3 negocios | Abierto, CI en verde |
| #2 | Motor: parser por reglas, libreta, fiados, recordatorios 1:1, resumen, simulador | Abierto |
| #3 | Interfaz con voz, pago de prueba, IA opcional | Abierto |
| #4 | Auditoría, presupuesto, prospección, estado y README | Abierto |

Orden de fusión: #1 → #2 → #3 → #4 (cada uno sale del anterior).

## Qué funciona
- Dictar o escribir ventas, gastos, fiados y cobros; entiende modismos de AR, MX y ES y responde siempre en neutro.
- Caja de hoy y de la semana, gastos por categoría, libreta de fiados con fecha acordada.
- Recordatorios de cobro uno a uno con enlace de pago de prueba según el país; el pago simulado actualiza la libreta.
- Resumen semanal en texto y en audio; simulador «¿y si…?» de precios.
- IA opcional (Claude o gateway compatible con OpenAI) solo para frases que las reglas no entienden.
- 63 tests, typecheck y build en verde; `npm audit` sin vulnerabilidades.

## Pendiente
- [ ] Revisar y fusionar los 4 PR.
- [ ] Prueba manual del micrófono y del audio en Chrome (escritorio y Android) y Safari (iPhone).
- [ ] Desplegar una preview (Vercel) — no se ha desplegado nada.
- [ ] Grabar el vídeo de 60 s (guion en `PROSPECCION.md`).
- [ ] Rellenar `[TARIFA_HORA_USD]` y `[CUOTA_MENSUAL_USD]` en `PRESUPUESTO.md`.
- [ ] Fase 2: WhatsApp Cloud API, transcripción en servidor, Supabase con RLS, pagos reales por país (ver `ALCANCE.md`).
- [ ] Antes de producción: CSP completa con nonces y límite de peticiones compartido (ver `AUDITORIA.md`).

## Límites conocidos (honestos)
- El parser por reglas entiende frases cortas y habituales. Si en una frase van una venta y un fiado a la vez, pide decirlas por separado en vez de anotar mal. Frases largas o raras pueden no entenderse; la IA opcional cubre parte de esos casos.
- El dictado depende del navegador (Firefox no lo trae) y en Chrome el audio pasa por Google.
- El simulador usa una elasticidad supuesta; el dato fiable es el punto de equilibrio.
- Los datos de la demo viven en el navegador: si se borran los datos del sitio, se pierden.
