# Fábrica · Libreta

Proyecto de Jorge Lamelas: socio contable por notas de voz para pequeños negocios de Latinoamérica y España.
El dueño habla (Web Speech API del navegador, sin claves) o escribe en un chat que simula WhatsApp, y Libreta
anota ventas, gastos y fiados, lleva la caja, prepara recordatorios de cobro uno a uno, hace el resumen semanal
y simula cambios de precio. Alcance en `ALCANCE.md`.

## Comandos
- `npm run dev`: servidor en http://localhost:3000 (sin claves funciona el modo demo por reglas).
- `npm test`: tests (Vitest). Deben pasar siempre antes de commitear.
- `npm run typecheck` y `npm run build`: los ejecuta también la CI.

## Arquitectura (respétala)
- `src/libreta/config.ts`: lo ÚNICO que cambia por cliente (moneda, impuestos, métodos de pago, rubro, productos,
  categorías de gasto, clientes). Trae 3 negocios demo: almacén (AR), peluquería (MX) y bar (ES).
- `src/libreta/neutro.ts`: detector de voseo y modismos; los tests lo pasan sobre todas las plantillas.
- `src/libreta/texto/`: normalización, números dichos en voz ("quince lucas", "dos mil quinientos") y fechas
  relativas ("el viernes", "la otra semana"). Puro y testeable.
- `src/libreta/parser.ts`: interpreta una frase en una `Interpretacion` tipada (venta, gasto, fiado, cobro,
  consulta, simulación, deshacer). Entiende modismos regionales; nunca responde con ellos.
- `src/libreta/libreta.ts`: estado y reglas (caja, gastos por categoría, fiados, cobros parciales). Puro.
- `src/libreta/recordatorios.ts`, `pagos.ts`: recordatorios 1:1 en la fecha acordada y enlaces de cobro según
  país (todos simulados en la demo y marcados como de prueba).
- `src/libreta/resumen.ts`, `simulador.ts`: resumen semanal (texto y versión para audio) y "¿y si…?" de precios.
- `src/libreta/asistente.ts`: orquesta frase → interpretación → libreta → respuesta. `llm.ts`: interpretación
  opcional con un modelo (solo en el servidor, con clave); si no hay clave, reglas.
- `src/app/`: interfaz (chat + panel), página de pago de prueba y la ruta API del intérprete con IA.

## Convenciones
- Código y comentarios en español. Todos los textos visibles en español latinoamericano neutro con tuteo:
  sin voseo ni modismos ("dinero", no "plata"; "cita", no "turno"; "anticipo", no "seña"). Solo los tests pueden
  contener modismos, porque comprueban que el parser los entiende.
- Toda regla de negocio nueva va en el motor con su test, no en la UI ni en el prompt.
- Recordatorios de cobro: siempre uno a uno, amables y enviados a mano por el dueño. Nada de envíos masivos ni automáticos.
- Pagos simulados: siempre dicen que son de prueba y no imitan el aspecto de ninguna marca.
- En la demo los datos viven en el navegador de quien la usa (cada visitante solo ve su libreta).
  Para producción se sustituye el almacén por Supabase con RLS por negocio, sin tocar el motor.
