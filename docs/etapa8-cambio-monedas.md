# Etapa 8 — Cambio de monedas

## Operación

Disponible en **Finanzas → Cambio de monedas** (`/cambio-monedas`). No agrega una sección principal. Conserva el rediseño administrativo y la navegación móvil de siete secciones.

1. Configurar **cuentas reales** de efectivo/banco y saldos conciliados en Caja y bancos. Para cambios se necesitan pesos y dólares; para transferencias propias, dos cuentas distintas de la misma moneda.
2. Elegir compra/venta de moneda o transferencia propia. Indicar fecha, qué/cuánto entrega la agencia y qué/cuánto recibe, con cuentas específicas.
3. Opcionalmente agregar contraparte, referencia, observaciones y comprobante PNG/JPG/PDF (hasta 3 MiB), comisión explícita y cotización de referencia manual.
4. **Revisar saldos** y luego **Confirmar operación**. Los cambios del formulario invalidan la vista previa anterior.
5. Consultar historial, buscar contraparte/referencia/usuario y filtrar fechas, tipo y liquidación. El detalle muestra responsable, cotización histórica, cheques, movimientos y auditoría.
6. Para corregir: indicar un motivo y **Anular con reversiones**. No se edita ni elimina el historial. La reversión puede rechazarse si faltan fondos para devolver lo recibido; en tal caso no produce efectos parciales.

La pantalla no crea cuentas, saldos ni movimientos de demostración. Si falta configuración, explica cómo completarla. Los cinco cobros históricos pendientes de conciliación se conservan: este módulo no los concilia ni importa automáticamente.

## Contabilidad y cotización

- `fromAccountId/fromAmount`: lo que entrega la agencia (egreso).
- `toAccountId/toAmount`: lo que recibe (ingreso).
- `THIRD_PARTY`: monedas distintas ARS/USD. Cotización implícita histórica **ARS por USD**, derivada exclusivamente de ambos importes ingresados. Usa `Prisma.Decimal` y almacenamiento `Decimal(14,6)`; importes `Decimal(14,2)`.
- `OWN_TRANSFER`: igual importe y moneda, cuentas distintas. Crea `FinancialTransfer` y movimientos `INTERNAL_TRANSFER_OUT/IN`. Sin cotización, comisión ni ganancia.
- Comisión explícita: movimiento `EXCHANGE_COMMISSION` separado, en su cuenta/moneda. El resumen devuelve `exchangeCommissions.ARS/USD`, fuera del ingreso comercial.
- Sin referencia manual, rentabilidad **No determinada**. Con referencia manual ARS/USD informa una diferencia de valoración en ARS: al comprar USD, `(referencia − implícita) × USD`; al vender, `(implícita − referencia) × USD`. No supone costo contable de inventario de moneda ni crea un ingreso por esa diferencia.
- El principal intercambiado nunca se considera ganancia. No se suman ARS y USD ni se consultan mercados externos.

## Cheques

Se reutilizan los cheques y estados existentes, no un libro paralelo. Se admite un cheque recibido o emitido por operación.

- Recibido: requiere cartera activa y **banco de destino de la misma moneda**. La cartera registra custodia, excluida de `available`. Debe acreditarse exactamente en el banco seleccionado para la operación. Si hay varias carteras, la elección es explícita.
- Emitido: requiere banco emisor como cuenta de entrega. No hay débito bancario anticipado.
- Con cheque pendiente o depositado, **ambas piernas y la comisión quedan diferidas**. La vista previa distingue saldo al confirmar y saldo al liquidarse. No se anticipa efectivo contra cheques pendientes.
- Al confirmar `CLEARED` desde Cheques, se vincula `CHECK_CLEARING_IN` o `CHECK_SETTLEMENT` con su pierna, sin contabilizar otra vez el mismo importe. La contraparte y comisión se liberan en la misma transacción.
- `REJECTED`/`CANCELED`: cancela la liquidación retenida. Un rechazo posterior a acreditación revierte fondos, contraparte y comisión de forma atómica, sujeto a fondos suficientes.
- No se permite `DELIVERED`/endoso para cheques vinculados. Sus cambios requieren también permiso de escritura cambiaria.
- Estados de liquidación: `PENDING` sin fondos efectivos; `PARTIAL` si solo parte quedó efectiva; `COMPLETED` al liberarse todas las piernas; `CANCELED` por cancelación/rechazo y `VOIDED` por anulación auditada. En el flujo actual de un cheque ambas piernas se liberan atómicamente, sin un estado parcial observable en el caso normal.

## API y seguridad

Prefijo `/api/finance/exchanges`:

| Método | Ruta | Permiso |
| --- | --- | --- |
| GET | `/` (q, fechas, kind, currency, status, settlementStatus, page, limit) | `finance.exchanges.read` |
| POST | `/preview` (HTTP 200, sin escrituras) | `finance.exchanges.read` |
| GET | `/:id` | `finance.exchanges.read` |
| GET | `/:id/proof` | `finance.exchanges.read` |
| POST | `/` | `finance.exchanges.write` |
| POST | `/:id/void` (`reason`) | `finance.exchanges.write` |

Sesión administrativa y CSRF obligatorios en mutaciones. ADMIN y EMPLEADO tienen lectura/escritura; CONSULTA solo lectura. Comprobantes protegidos por sesión/permisos. El campo API `feeCurrency` se almacena como `commissionCurrency`.

`FinanceService.execute()` serializa escrituras con advisory lock y transacción; todos los asientos usan `post()`, incluyendo validación de saldo sin negativos. Idempotencia persistente: clave del cliente o hash determinista de payload/actor si no se proporciona; mismo intento devuelve la operación existente, una clave reutilizada con otros datos genera conflicto. La interfaz conserva clave/payload ante respuesta perdida. Operaciones y cambios de piernas/cheques tienen `AuditLog`; términos financieros protegidos por triggers. No se permite revertir una sola pierna desde movimientos manuales.

## Migraciones y verificación

- `20261223000800_etapa8_enums`
- `20261223000810_etapa8_cambio_monedas`

No crean cuentas, movimientos ni saldos operativos. Respaldo previo externo al repositorio: `sf-motos-pre-etapa8-20261226.dump` y snapshot `sf-motos-pre-etapa8-20261226-state.json` en el directorio temporal aprobado de OpenCode.

```powershell
cd backend
npm test
npm run test:browser
npm run build
node scripts/financial-state.mjs verify "C:\Users\Agustin\AppData\Local\Temp\opencode\sf-motos-pre-etapa8-20261226-state.json"
cd ..\frontend
npm run build
```

Harness exclusivamente en `sf_motos_intelligence_test`, backend 3002 y frontend 3003. Incluye las 96 pruebas previas, integración de Etapa 8 y navegadores de etapas anteriores/rediseño más cambio, reversión, cheque, falta de configuración y ajuste a 320/390/768/1440 px. El caso visual sin cuentas simula únicamente la respuesta HTTP, sin modificar la base operativa.

No ejecutar simultáneamente dos harness ni compilar backend mientras otro proceso `nest start --watch` recompila el mismo `dist`. Para verificar frontend sin interferir con el servidor de desarrollo activo se puede usar `$env:NEXT_DIST_DIR = '.next-etapa8'; npm run build` en una terminal separada; ese directorio de compilación está ignorado por Git.

**Etapa 9 no iniciada: requiere autorización.**

## Resultado de cierre — 26/12/2026

- `npm run test:browser`: **144/144 aprobadas**. Incluye las 96 integraciones anteriores, 15 de Etapa 8, 4 de flujo del dashboard, 3 de presentación y 26 pruebas de navegador.
- `node --test test/acceso.browser.mjs` desde frontend: **8/8 aprobadas** (acceso administrativo y portal). Total de cierre: **152/152**.
- Compilaciones de backend y frontend exitosas; frontend con salida aislada `.next-etapa8` para evitar interferir con desarrollo. `npx tsc --noEmit` exitoso en ambos proyectos y esquema Prisma válido.
- Verificación contra el snapshot operativo: **sin cambios financieros**. Permanecen 6 ventas, 6 pagos, 5 cuotas, 13 motos, 1 cheque, 5 clientes, **0 cuentas**, **0 movimientos** y **5 cobros confirmados sin libro pendientes de conciliación**.
- Backend, proxy de API y acceso frontend responden HTTP 200 en puertos 3001/3000; health informa `etapa-8`.
- Capturas de la regresión responsive: `C:\Users\Agustin\AppData\Local\Temp\opencode\sf-motos-redesign-Galspf`. Registro completo de la corrida: `C:\Users\Agustin\AppData\Local\Temp\opencode\etapa8-browser-final.log`.
