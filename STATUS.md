# STATUS · Libreta

Última actualización: 28/11/2026.

## Test de humo con Playwright (28/11/2026)
- `npm run test:e2e` (tras `npm run build`): portada sin errores de consola ni desbordamiento a 390 px, fiado escrito que sube «Te deben»,
  arranque y parada del modo presentación, y página de pago de prueba. 4 tests en unos 9 s; también en la CI.

## Modo presentación (28/11/2026)
- Botón «Modo presentación (60 s)»: ejecuta el guion de `PROSPECCION.md` con el almacén y datos de ejemplo limpios:
  dictado simulado con onda de voz, fiado a doña Marta, recordatorios, pago de prueba de Carlos, resumen en voz y «¿y si subo la carne un 10 %?».
- Rótulos del guion arriba, con progreso por pasos, botones «Detener» y «Reiniciar» (vuelve a los datos de ejemplo).
- El guion vive en `src/libreta/presentacion.ts` y las frases pasan por el motor real (sin respuestas escritas a mano). 4 tests nuevos (70 en total).
- Verificado con Playwright: los 8 pasos en 60 s sin errores de consola.

## Rediseño visual (28/11/2026)
- Identidad propia: la página entera es una libreta cuadriculada verde-gris pálido con margen rojo y la fecha apuntada en él.
  Las anotaciones, los totales y los nombres van «a mano» (Kalam); el texto de lectura en Lexend. Ambas fuentes OFL, alojadas en el repo.
- Elemento memorable: «Te deben» rodeado con un círculo de lápiz rojo que se traza al cambiar la cifra; la caja de hoy, con subrayado doble.
- Onda de voz dibujada mientras se dicta (sube con cada palabra que llega del dictado; no abre el micrófono por su cuenta). Quieta con movimiento reducido.
- Verificado: typecheck, tests y build en verde; sin errores de consola; sin desbordamiento a 390 px.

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
| #5 | Motor, interfaz con voz, pago de prueba, IA opcional y documentos (sustituye a #2, #3 y #4, cerrados al borrarse sus ramas base) | Fusionado en main |
| #6 | Auditoría fase 4: CSP con nonce | Fusionado en main |
| #7 | Rediseño visual: libreta cuadriculada | Abierto |
| #8 | Modo presentación del guion de 60 s (incluye #7) | Abierto |
| (nuevo) | Test de humo con Playwright (incluye #7 y #8) | Abierto |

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
- [ ] Grabar el vídeo de 60 s con el modo presentación (guion en `PROSPECCION.md`).
- [ ] Rellenar `[TARIFA_HORA_USD]` y `[CUOTA_MENSUAL_USD]` en `PRESUPUESTO.md`.
- [ ] Fase 2: WhatsApp Cloud API, transcripción en servidor, Supabase con RLS, pagos reales por país (ver `ALCANCE.md`).
- [ ] Antes de producción: límite de peticiones compartido (ver `AUDITORIA.md`).

## Límites conocidos (honestos)
- El parser por reglas entiende frases cortas y habituales. Si en una frase van una venta y un fiado a la vez, pide decirlas por separado en vez de anotar mal. Frases largas o raras pueden no entenderse; la IA opcional cubre parte de esos casos.
- El dictado depende del navegador (Firefox no lo trae) y en Chrome el audio pasa por Google.
- El simulador usa una elasticidad supuesta; el dato fiable es el punto de equilibrio.
- Los datos de la demo viven en el navegador: si se borran los datos del sitio, se pierden.
