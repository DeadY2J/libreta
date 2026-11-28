# STATUS · Libreta

Última actualización: 28/11/2026.

## Revisión del 28/11/2026 (auditoría fase 4)
- CSP completa con nonce por petición (`src/proxy.ts`), verificada en navegador sin errores.
- Typecheck, 66 tests, build y `npm audit` (0 vulnerabilidades) en verde; axe sin incidencias en la vista inicial; sin desbordamiento a 375 px.
- Pendiente con cuentas reales (no se da por bueno): Micrófono y lectura en voz alta en Chrome/Android y Safari/iPhone reales (no se pueden probar sin cabeza), IA real con clave, y Supabase con RLS por negocio.
- Detalle en `AUDITORIA.md`. No desplegado.

## Estado
**MVP terminado en modo demo** (sin claves).

| PR | Contenido | Estado |
|---|---|---|
| #1 | Alcance, base del proyecto, CI, configuración de 3 negocios | Fusionado en main |
| #5 | Motor, interfaz con voz, pago de prueba, IA opcional y documentos (sustituye a #2, #3 y #4, cerrados al borrarse sus ramas base) | Abierto |

## Qué funciona
- Dictar o escribir ventas, gastos, fiados y cobros; entiende modismos de AR, MX y ES y responde siempre en neutro.
- Caja de hoy y de la semana, gastos por categoría, libreta de fiados con fecha acordada.
- Recordatorios de cobro uno a uno con enlace de pago de prueba según el país; el pago simulado actualiza la libreta.
- Resumen semanal en texto y en audio; simulador «¿y si…?» de precios.
- IA opcional (Claude o gateway compatible con OpenAI) solo para frases que las reglas no entienden.
- 63 tests, typecheck y build en verde; `npm audit` sin vulnerabilidades.

## Pendiente
- [ ] Prueba manual del micrófono y del audio en Chrome (escritorio y Android) y Safari (iPhone).
- [ ] Desplegar una preview (Vercel) — no se ha desplegado nada.
- [ ] Grabar el vídeo de 60 s (guion en `PROSPECCION.md`).
- [ ] Rellenar `[TARIFA_HORA_USD]` y `[CUOTA_MENSUAL_USD]` en `PRESUPUESTO.md`.
- [ ] Fase 2: WhatsApp Cloud API, transcripción en servidor, Supabase con RLS, pagos reales por país (ver `ALCANCE.md`).
- [ ] Antes de producción: límite de peticiones compartido (ver `AUDITORIA.md`).

## Límites conocidos (honestos)
- El parser por reglas entiende frases cortas y habituales. Si en una frase van una venta y un fiado a la vez, pide decirlas por separado en vez de anotar mal. Frases largas o raras pueden no entenderse; la IA opcional cubre parte de esos casos.
- El dictado depende del navegador (Firefox no lo trae) y en Chrome el audio pasa por Google.
- El simulador usa una elasticidad supuesta; el dato fiable es el punto de equilibrio.
- Los datos de la demo viven en el navegador: si se borran los datos del sitio, se pierden.
