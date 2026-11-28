# Auditoría · Libreta

Fecha: 28/11/2026 · Alcance: repositorio `libreta` (Next.js 16, datos de la demo en el navegador, IA opcional, pagos simulados).
Metodología: revisión de código de la ruta API, la página de pago de prueba y el motor; comprobaciones ejecutadas (typecheck, tests, build, `npm audit`, cabeceras con `curl -I` contra `next start`, recorrido con Playwright en escritorio y móvil).

## Resultado

Sin fallos críticos ni altos abiertos. Un hallazgo medio se corrigió en esta pasada; el resto son medios/bajos documentados, la mayoría propios de una demo y que se resuelven al pasar a producción (fase 2).

## Seguridad

| # | Gravedad | Hallazgo | Estado |
|---|----------|----------|--------|
| S1 | Media | El chat convertía en enlace cualquier URL que contuviera `/pago/prueba?`, también de otros dominios escritos por el usuario. | **Corregido**: solo se enlazan rutas relativas o del propio origen (`Rico` en `libreta-app.tsx`). React escapa todo el texto; no hay `dangerouslySetInnerHTML`. |
| S2 | Media | `/api/interpretar` gasta dinero de IA por petición. | **Mitigado**: solo existe con clave configurada, 10 peticiones/min por IP, texto ≤ 500 caracteres, ≤ 200 clientes, y la interfaz solo lo llama si las reglas no entienden la frase. Límite en memoria: con varias instancias hace falta uno compartido (Upstash/Redis o el firewall de la plataforma). |
| S3 | Media | La salida del LLM podría inventar productos, importes o fechas (o venir manipulada por inyección en la frase). | **Mitigado**: `validarInterpretacion` (Zod) rechaza tipos desconocidos, importes ≤ 0, fechas futuras o de hace más de un año y vencimientos pasados; los importes de productos se recalculan con el precio de lista y las categorías inventadas caen en «otros». Tests incluidos. El modelo nunca toca la libreta directamente. |
| S4 | Media | CSP completa (script-src/style-src) no aplicada: Next.js necesita nonces para sus scripts en línea. | **Corregido (28/11/2026)**: CSP completa con nonce por petición en `src/proxy.ts` (ver sección de revisión). |
| S5 | Media | Web Speech API: en Chrome el audio se transcribe en servidores de Google. El dueño dicta importes y nombres de clientes. | Documentado en ALCANCE y aquí. Para producción: transcripción propia (Whisper o similar) y aviso de privacidad. |
| S6 | Baja | La página de pago de prueba acepta cualquier importe en la URL. | Aceptado: solo modifica la libreta del propio navegador y está marcada como prueba. Con pagos reales, el importe se fija en el servidor y se confirma por webhook firmado. |
| S7 | Baja | Datos en `localStorage` sin cifrar y sin límite de tamaño. | Aceptado para la demo (solo los ve quien los escribe). En producción: Supabase con RLS por negocio. |
| S8 | Baja | La página de pago con parámetros inválidos responde 200 con «Enlace no válido» en vez de 404. | Abierto (cosmético). |

Comprobado sin hallazgos:
- **Permisos / cada usuario solo ve sus datos**: el servidor no guarda ninguna libreta; cada visitante trabaja sobre su `localStorage`. No hay endpoints que lean o escriban datos de negocio.
- **Validación de entradas**: `/api/interpretar` valida con Zod (slug, texto 1–500, fecha, clientes); `/pago/prueba` valida todos los parámetros con regex y enum (`ParametrosPago`), con test de rechazo de `<script>`, importes negativos y métodos inexistentes.
- **Secretos**: ninguno en el código; `.env.example` sin valores; `.gitignore` excluye `.env*`. Los errores del proveedor de IA nunca se devuelven al cliente (test que comprueba que la clave no aparece en la respuesta).
- **Webhooks**: no hay webhooks en esta entrega (pagos simulados).
- **Recordatorios**: nunca hay envío automático ni masivo. Cada recordatorio se copia y se marca como enviado de uno en uno; `marcarEnviado` rechaza duplicados y respeta días mínimos y tope diario (tests).
- **Marcas**: la página de pago dice «Pago de prueba · no se cobra dinero real», no pide datos y no usa logos ni colores de ningún método de pago.
- **Cabeceras** (verificado con `curl -I`): nosniff, X-Frame-Options DENY, Referrer-Policy, HSTS, CSP mínima, `Permissions-Policy` con `microphone=(self)` y cámara/geolocalización/pago desactivados, sin `X-Powered-By`.
- **Dependencias**: `npm audit` → 0 vulnerabilidades.

## Calidad

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` | OK |
| `npm test` | OK · 63 tests (texto, parser, libreta, recordatorios, asistente, resumen, simulador, interfaz y API) |
| `npm run build` | OK · `/`, `/pago/prueba`, `/api/interpretar` |
| CI | `.github/workflows/ci.yml` (typecheck, test, build) en cada PR. |
| Textos | Test que pasa el detector de neutro sobre todas las respuestas, recordatorios, resúmenes, simulaciones y archivos de `src/app`, alimentado con frases con voseo y modismos de AR, MX y ES. |
| Accesibilidad | Botones con `aria-label`, chat con `aria-live`, pestañas con `role="tab"`/`aria-selected`, foco visible, `prefers-reduced-motion` respetado, contraste de texto secundario ≈ 5,3:1. Pendiente: `aria-controls`/`tabpanel` y navegación con flechas en las pestañas. |
| Móvil | Sin scroll horizontal a 390 px (Playwright); el chat queda arriba y la libreta debajo. |
| Rendimiento | Página principal estática; el motor corre en el navegador (sin viajes al servidor salvo la IA opcional). |
| Pendiente de prueba manual | Micrófono y lectura en voz alta (no se pueden probar en un navegador sin cabeza). Probar en Chrome de escritorio y Android, y Safari de iPhone. |

## Revisión del 28/11/2026 (fase 4 completa)

Pasada de auditoría sobre `main` de las seis apps de la Fábrica, en la nube. Resultado: **sin críticos, altos ni medios
abiertos que se puedan corregir sin cuentas reales**. Lo que depende de cuentas reales queda pendiente y no se da por bueno.

Corregido en esta pasada:
- **CSP completa** (S4): `src/proxy.ts` genera un nonce por petición y aplica `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'`
  (sin `unsafe-inline` ni `unsafe-eval` en producción), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`
  y `upgrade-insecure-requests`. `style-src` mantiene `'unsafe-inline'` porque React usa atributos `style` (riesgo bajo). Las páginas
  pasan a render dinámico (`connection()` en el layout) para que el nonce sea nuevo en cada visita. Las rutas API llevan
  `frame-ancestors 'none'; object-src 'none'; base-uri 'none'`. Política en `src/*/csp.ts` con test (`tests/csp.test.ts`).

Comprobado (todo contra `next build` + `next start`, Chromium sin cabeza):

| Comprobación | Resultado |
|---|---|
| Typecheck · tests · build | OK · 66 tests en verde · OK |
| `npm audit` | 0 vulnerabilidades |
| CSP en navegador | Cabecera con nonce en la página; scripts de Next con nonce; React hidrata y responde a clics; 0 errores en consola |
| Accesibilidad (axe-core 4.10, WCAG 2 A/AA, vista inicial) | 0 incidencias |
| Móvil (375 px) | Sin desbordamiento horizontal |
| Rendimiento (Pixel 5 emulado, CPU ×4, red lenta) | LCP 2,6 s · CLS 0 · TTFB ≈ 150 ms (local) |
| Voseo y modismos | Ninguno fuera de los tests de modismos y de los patrones que sirven para entender al usuario |
| Documentos de la Fábrica | ALCANCE, AUDITORIA, PRESUPUESTO (marcadores `[TARIFA_HORA_USD]` y `[CUOTA_MENSUAL_USD]` sin rellenar), PROSPECCION y STATUS presentes |

Límites honestos de esta pasada: axe solo cubre la vista inicial (no todos los estados), el rendimiento se midió en local
(no en Vercel ni con Lighthouse) y no hubo prueba en móviles físicos.

**Pendiente que no se puede dar por bueno sin cuentas reales:** Micrófono y lectura en voz alta en Chrome/Android y Safari/iPhone reales (no se pueden probar sin cabeza), IA real con clave, y Supabase con RLS por negocio.
