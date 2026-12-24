# PRESUPUESTO · Libreta

> Fase 5. Rellena `[TARIFA_HORA_USD]`, `[CUOTA_MENSUAL_USD]` y el tipo de cambio del día antes de enviarlo.
> Las horas salen de `ALCANCE.md`.

## 1. Cliente propio

### Desarrollo (pago único)

| Concepto | Horas | Importe (USD) |
|---|---|---|
| MVP (lo que hay en este repo, adaptado al negocio: productos, precios, clientes, métodos de pago) | 52 | 52 × [TARIFA_HORA_USD] |
| Adaptación a un negocio concreto (cargar catálogo, categorías, pruebas con el dueño) | 6 | 6 × [TARIFA_HORA_USD] |
| **Subtotal MVP** | **58** | **58 × [TARIFA_HORA_USD]** |

### Integraciones (fase 2, opcionales)

| Integración | Horas | Importe (USD) |
|---|---|---|
| WhatsApp Cloud API: el dueño manda audios a un número y Libreta responde | 14 | 14 × [TARIFA_HORA_USD] |
| Transcripción de audio en servidor (sustituye a la del navegador) | 6 | 6 × [TARIFA_HORA_USD] |
| Persistencia en Supabase con RLS por negocio y acceso con enlace mágico | 12 | 12 × [TARIFA_HORA_USD] |
| Enlaces de pago reales de UN método (Mercado Pago, SPEI, Bizum, Pix o Nequi) con webhook firmado | 8 por método | 8 × [TARIFA_HORA_USD] |
| Exportar a Excel/PDF para el contador | 4 | 4 × [TARIFA_HORA_USD] |

### Mantenimiento mensual

| Concepto | Importe |
|---|---|
| Cuota de mantenimiento (alojamiento, base de datos, actualizaciones, cambios menores de catálogo, soporte por WhatsApp) | [CUOTA_MENSUAL_USD] / mes |
| Costes de terceros, a cargo del cliente y facturados a costo | Mensajes de WhatsApp según la tarifa de Meta para su país, IA opcional según uso. Se estiman con el cliente según su volumen; con poco uso la IA es de céntimos al mes porque solo se llama cuando las reglas no entienden. |

Alojamiento y base de datos, incluidos en la cuota:
- Alojamiento: plan de pago apto para uso comercial (Vercel Pro, desde 20 USD al mes, o alternativa equivalente).
- Base de datos: según la tarifa vigente del proveedor.

### En moneda local

Convierte con el tipo de cambio del día de envío (indícalo en el PDF con fecha):

| | USD | ARS | MXN | EUR |
|---|---|---|---|---|
| MVP | 58 × [TARIFA_HORA_USD] | × [TC_ARS] | × [TC_MXN] | × [TC_EUR] |
| Cuota mensual | [CUOTA_MENSUAL_USD] | × [TC_ARS] | × [TC_MXN] | × [TC_EUR] |

### Condiciones sugeridas
- 50 % al aprobar, 50 % a la entrega. Cuota mensual por adelantado.
- 30 días de garantía sobre lo entregado.
- El cliente es dueño de sus datos; exportación disponible en cualquier momento.

## 2. Encargo vía Kodarvia

El precio lo fija Kodarvia. Antes de postularte, compara:

| | Valor |
|---|---|
| Horas estimadas para un encargo parecido (MVP adaptado) | 58 h (+ integraciones que pidan) |
| Pago de Kodarvia | [PAGO_KODARVIA_USD] |
| Tarifa efectiva | [PAGO_KODARVIA_USD] ÷ 58 h |
| ¿Compensa? | Solo si la tarifa efectiva ≥ [TARIFA_HORA_USD] o si el encargo aporta portfolio que valga la diferencia. |

Recuerda las condiciones de su acuerdo: cesión total del código (no podrías reutilizar este repo tal cual en ese encargo sin aclararlo), 30 días de garantía, pagos manuales desde 100 € y no captar al cliente final durante 12 meses.

## 3. Riesgos que afectan al precio
- Si el cliente quiere WhatsApp real desde el día 1, suma las 14 + 6 h y el trámite de verificación de Meta (días, no horas).
- Cada método de pago real es una integración distinta: presupuesta solo el del país del cliente.
- La facturación electrónica (ARCA, CFDI) NO está incluida: es un proyecto aparte (Presupuestín fase 2).
