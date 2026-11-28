# ALCANCE · Libreta

> Fase 1 de la Fábrica. Documento vivo: se actualiza si cambia el alcance.

## 1. Problema del negocio

En miles de almacenes, peluquerías y bares de Latinoamérica y España la contabilidad es una libreta de papel
(o la memoria del dueño). Tres dolores concretos:

1. **No saben cuánto ganan.** Anotan ventas a ratos y los gastos casi nunca; la caja "no cuadra".
2. **El fiado se pierde.** Se fía a vecinos de confianza, pero nadie recuerda fechas e importes, y cobrar da
   vergüenza. Ese dinero no vuelve.
3. **Ponen precios a ojo.** Suben o no suben sin saber qué pasa con el margen.

No van a usar un programa contable: sí hablan por WhatsApp todo el día. Libreta se usa **hablando**.

## 2. Usuarios

| Usuario | Qué hace |
|---|---|
| Dueño del negocio | Dicta o escribe lo que pasa ("vendí tres kilos de carne", "le fié a doña Marta"), revisa la caja, envía recordatorios uno a uno, escucha el resumen, prueba precios. |
| Cliente que debe | Recibe un recordatorio amable y personal con un enlace de pago. No usa la app. |

## 3. Funcionalidades

### MVP (esta entrega, modo demo sin claves)
1. **Entrada por voz o texto**: micrófono del navegador (Web Speech API, sin claves) o chat que simula WhatsApp.
2. **Intérprete por reglas, offline**: ventas, gastos, fiados, cobros de fiados (totales y parciales), consultas
   ("¿quién me debe?", "¿cuánto hice esta semana?"), simulación de precios y "borra lo último".
   Entiende cantidades y productos ("dos kilos de carne"), números dichos ("quince lucas", "mil quinientos"),
   fechas relativas ("el viernes", "la otra semana", "a fin de mes") y modismos de AR, MX y ES.
   **Agente LLM opcional** (Claude o gateway compatible con OpenAI) solo si hay clave y solo para frases que las
   reglas no entienden; devuelve la misma estructura validada con Zod.
3. **Libreta**: caja (ventas + cobros − gastos), gastos por categoría, lista de fiados con fecha acordada y saldo.
4. **Cobros**: el día acordado (o después, si sigue pendiente) Libreta prepara **un recordatorio por persona**,
   amable, con enlace de pago del método del país (Mercado Pago, Pix, Nequi, SPEI, Bizum). El dueño lo revisa y
   lo envía a mano. Nunca envíos masivos ni automáticos; mínimo de días entre recordatorios a la misma persona.
   En la demo los enlaces abren una **página de pago de prueba** que lo dice claramente y no imita ninguna marca.
5. **Resumen semanal** en texto y en audio (speechSynthesis del navegador), comparado con la semana anterior.
6. **Simulador "¿y si…?"** de precios con las ventas reales del negocio: ingresos, margen y cuántas ventas
   puedes perder antes de ganar menos.
7. **Configuración en un solo archivo** (`src/libreta/config.ts`): moneda, impuestos, métodos de pago, rubro,
   productos y clientes. Tres negocios demo: almacén en Rosario (ARS), peluquería en Guadalajara (MXN) y bar en
   Vigo (EUR).

### Fase 2 (fuera de esta entrega)
- WhatsApp Cloud API real: el dueño manda audios a un número y Libreta responde (transcripción con Whisper o similar).
- Persistencia en Supabase con RLS por negocio y acceso con enlace mágico.
- Enlaces de pago reales (preferencias de Mercado Pago, QR Pix, SPEI con referencia, solicitud Bizum) con webhooks firmados.
- Exportar a Excel o PDF para el contador; facturación electrónica (se conecta con Presupuestín).
- Stock básico a partir de las ventas dictadas.

## 4. Criterios de aceptación

- [ ] "le fié dos kilos de carne a doña Marta, me paga el viernes" crea un fiado de 2 × precio de la carne a
      nombre de Marta Giménez con vencimiento el viernes siguiente.
- [ ] El parser entiende al menos: "quince lucas" (AR), "me quedó a deber" (MX), "apúntale dos cañas" (ES),
      "me pagó la mitad", "pagué la luz, 15 mil".
- [ ] Un cobro sin importe salda la deuda completa; un cobro parcial descuenta del fiado más antiguo.
- [ ] El día del vencimiento aparece un recordatorio por persona (no por fiado), con el total y el enlace del
      método del país; no vuelve a aparecer hasta pasados los días configurados.
- [ ] Ningún botón envía varios recordatorios a la vez.
- [ ] El resumen semanal suma bien y se puede escuchar.
- [ ] El simulador calcula ingreso y margen antes/después y el punto de equilibrio de unidades.
- [ ] Todos los textos generados pasan el detector de neutro en los tres negocios.
- [ ] Sin claves todo funciona; con clave de IA, las frases raras se interpretan con el modelo.
- [ ] Typecheck, tests y build en verde en la CI.

## 5. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| El parser por reglas no entiende frases largas o raras | Medio | Responde "no te entendí" con ejemplos y nunca anota nada dudoso; LLM opcional como respaldo. |
| Web Speech API no está en todos los navegadores (Firefox) y en Chrome envía el audio a Google | Medio | Se detecta y se ofrece escribir; se avisa en la interfaz. En fase 2, transcripción propia. |
| Cobrar por WhatsApp puede parecer insistente o spam | Alto | 1:1, enviado a mano, tono amable, días mínimos entre recordatorios, tope diario. |
| Nombres de marcas de pago reales | Medio | Solo se nombran como método; la página de pago es neutra y dice "de prueba". |
| Datos financieros sensibles | Alto | En la demo, solo en el navegador del visitante. En producción, Supabase con RLS y cifrado en reposo. |
| El simulador se toma como predicción | Medio | La elasticidad es una suposición editable y la interfaz lo dice. |
| Crédito en la nube limitado | Medio | Núcleo (parser + libreta + fiados) primero y bien probado; interfaz después. |

## 6. Estimación

| Parte | Horas |
|---|---|
| Alcance, base del proyecto, configuración de 3 negocios, CI | 4 |
| Normalización, números y fechas en español | 6 |
| Parser por reglas + tests de modismos | 10 |
| Libreta, fiados, cobros parciales, recordatorios y enlaces | 8 |
| Resumen semanal y simulador de precios | 5 |
| Interfaz: chat, micrófono, panel, audio, página de pago de prueba | 12 |
| Agente LLM opcional | 3 |
| Auditoría, documentación y prospección | 4 |
| **Total MVP** | **52 h** |

Fase 2 (WhatsApp real, Supabase, pagos reales): estimación aparte, entre 40 y 60 h según el país.
