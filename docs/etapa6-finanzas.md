# Etapa 6 — Finanzas manuales

## Alcance

Se conservan las etapas aprobadas y la identidad visual. Pantallas: `/caja-bancos`, `/ingresos-egresos`, `/cuentas-por-pagar`, `/cheques`. Todas usan datos reales, formularios con confirmación, tarjetas adaptables a móvil, filtros y estados vacíos. El dashboard demostrativo previo no se reemplaza en esta etapa.

- Múltiples cajas, bancos y carteras en ARS/USD. No hay conversión automática ni descubierto habilitado.
- Saldo inicial mediante un asiento `OPENING_BALANCE`, incluso si es cero. El campo inicial es informativo: no se suma de nuevo cuando existe el asiento.
- Ingresos/egresos manuales con usuario, categoría, medio, fecha, referencia, observaciones y comprobante opcional. Si una llamada API omite categoría o medio, se usa Otros ingresos/Otros gastos y Efectivo/Transferencia bancaria según cuenta. No se permiten movimientos manuales genéricos sobre carteras.
- Transferencias de efectivo/bancos de igual moneda, en una sola transacción. Se excluyen del flujo comercial.
- Deudas con acreedor libre o proveedor, teléfono para futuros avisos, generación, vencimiento, importe, moneda, pagos parciales/totales y saldo. Crearlas no afecta caja; el pago genera solo un egreso, nunca un gasto adicional por registrar la deuda. Vencida se calcula al consultar, incluyendo deudas parcialmente pagadas fuera de fecha.
- Cheques manuales recibidos ingresan a cartera al registrarse; acreditarlos retira custodia y acredita banco juntos. Rechazo/anulación/entrega retira custodia. Emitidos no debitan al registrarse o entregarse: solo al confirmar débito. Fotografías y estados quedan auditados.
- Apertura de turno por caja física, consulta de movimientos del turno, conteo y cierre. Un arqueo abierto por cuenta, independiente por moneda. Un faltante/sobrante no ajusta el saldo. Correcciones mediante movimiento autorizado con motivo, nunca editando el cierre.
- Resumen: efectivo, bancos, cartera no disponible, pendientes de acreditación, deudas/vencimientos y movimientos recientes. Ingresos/egresos del período excluyen apertura, transferencias y traslados de cheques; sus reversiones reducen la categoría original.

## Integridad y concurrencia

`FinanceService.execute()` y `post()` son los puntos reutilizables para futuras integraciones **internas de backend**, no endpoints que admitan asientos arbitrarios del navegador. Actualmente no se invocan desde Ventas ni Compras.

Cada escritura financiera usa una transacción PostgreSQL: bloqueo asesor transaccional de la agencia, bloqueos de cuentas/obligaciones, validación, asientos, estado de dominio, `AuditLog` y resultado idempotente. La serialización global evita carreras de idempotencia y deadlocks de transferencias opuestas. Es una elección explícita para una agencia: prioriza integridad sobre throughput y deberá revisarse al pasar a múltiples agencias.

- Cálculos y sumatorias en `Prisma.Decimal`/`NUMERIC(14,2)`. La API mantiene la convención existente de serializar valores numéricos para presentación.
- Saldo derivado del libro, no un campo actual editable. Original + contrapartida se suman; no se excluye el original al revertir.
- `FinancialOperation.key` persiste la respuesta y SHA-256 de la solicitud canónica. Misma clave, usuario, operación y datos: mismo resultado aun tras reiniciar la API. Clave reutilizada con otros datos/usuario/operación: `409`.
- Manuales, transferencias y pagos de deudas requieren clave. Para altas/aperturas/estados es opcional por compatibilidad; **la interfaz siempre la envía** y la conserva al reintentar una misma solicitud tras perder una respuesta. Integraciones futuras deben proporcionarla, no confiar en claves generadas por servidor.
- Claves únicas también en asientos, transferencias y `reversalOfId`. Idempotencia y auditoría se confirman juntas: un rollback no consume la clave.
- Triggers impiden UPDATE/DELETE del libro y de resultados idempotentes, cambios de moneda/tipo/saldo inicial/fecha de cuentas y cambios en cierres confirmados. Validan moneda, signo y saldo no negativo en PostgreSQL.
- API no ofrece DELETE financiero. Revertir una transferencia o acreditación revierte **ambas partes** juntas. Revertir un pago restituye la deuda. Revertir un ingreso ya gastado se rechaza por fondos insuficientes.
- Una reversión no se puede volver a revertir. Para repetir una acreditación corregida se genera un ciclo nuevo con claves diferentes. Custodia se gestiona desde estados de cheques, no revirtiendo libremente sus asientos.
- Fecha anterior a apertura o a un cierre de caja confirmado: rechazada. Correcciones de períodos cerrados se registran en la fecha actual. No se confirman movimientos futuros.

Los comprobantes (JPG/PNG/WebP/PDF, máximo 3 MiB) y fotos (solo imágenes) se validan por firma binaria, se guardan fuera de `public`, con nombres aleatorios. El acceso exige sesión y permiso; las respuestas son `private, no-store` y `nosniff`. No se exponen rutas privadas, datos base64 ni credenciales en auditoría.

## Apertura financiera y conciliación previa a Etapa 7

1. Elegir fecha de corte y reunir conteos físicos, extractos, cheques físicos y deudas vigentes.
2. Inventariar explícitamente ventas, cobros/compras y cheques históricos incluidos en los saldos iniciales. No cargar otra vez esos cobros como ingresos manuales.
3. Crear cada cuenta con su fecha y saldo conciliado. La apertura no es ingreso comercial. Para cuentas preexistentes sin asiento de apertura se conserva su saldo heredado; no se fabrica un asiento retrospectivo.
4. Confirmar el acta general en Caja y bancos (`finance.opening`): fecha, usuario y notas de conciliación inalterables desde la API. La fecha no puede excluir movimientos ya existentes. El corte individual aplica aunque el acta general aún esté pendiente.
5. Cartera inicial: acordar si los cheques ya están incluidos en la apertura. No registrar como nuevos cheques manuales los ya incluidos o vinculados a pagos. Si se incluyen por saldo global, su futura identificación/asignación requiere conciliación explícita, no acreditar por estimar el saldo disponible de la cartera.
6. Las operaciones comerciales históricas y cheques de Etapa 5 se muestran sin duplicación. Su confirmación/anulación comercial continúa en Ventas. El módulo financiero rechaza cambios de estado en esos cheques para no alterar pagos/cuotas ni generar contabilidad prematura.
7. En Etapa 7 se necesitará una asignación explícita de cada origen histórico (incluido en apertura / pendiente de contabilización / excluido), clave persistente por origen y contrapartidas para reversiones comerciales. **No hay backfill ni activación automática implementada aquí.**

## API

Prefijo `/api/finance`. Toda ruta exige sesión administrativa; escrituras también CSRF. Los permisos finos se asignan por seed a ADMIN/EMPLEADO y solo `.read` a CONSULTA. No se considera `finance.write` una autorización comodín para omitir permisos específicos.

| Método | Ruta | Permiso |
| --- | --- | --- |
| GET / POST | `/accounts` | `finance.accounts.read` / `.write` |
| PATCH | `/accounts/:id` | `finance.accounts.write` |
| GET / POST | `/categories` | `finance.movements.read` / `.write` |
| PATCH | `/categories/:id` | `finance.movements.write` |
| GET / POST | `/movements` | `finance.movements.read` / `.write` |
| POST | `/movements/:id/void` | `finance.movements.write` |
| GET | `/movements/:id/proof` | `finance.movements.read` |
| POST | `/transfers` | `finance.movements.write` |
| GET / POST | `/payables` | `finance.payables.read` / `.write` |
| PATCH | `/payables/:id` | `finance.payables.write` |
| POST | `/payables/:id/payments` | `finance.payables.write` |
| GET / POST | `/checks` | `finance.checks.read` / `.write` |
| POST | `/checks/:id/status` | `finance.checks.write` |
| GET | `/checks/:id/photo` | `finance.checks.read` |
| GET / POST | `/cash-audits` | `finance.cash_audits.read` / `.write` |
| POST | `/cash-audits/open` | `finance.cash_audits.write` |
| POST | `/cash-audits/:id/close` | `finance.cash_audits.write` |
| GET | `/opening` | `finance.accounts.read` |
| POST | `/opening` | `config.write` + `finance.accounts.write` |
| GET | `/summary` | `.accounts.read` + `.movements.read` + `.payables.read` + `.checks.read` |

Movimiento: `direction`, `concept`, `amount` como string decimal, `currency`, `occurredAt`, `accountId`, `categoryId`, `paymentMethod`, `reference`, `notes`, `proofData`, `idempotencyKey`.

Transferencia: `fromAccountId`, `toAccountId`, `amount`, `currency`, `occurredAt`, `reference`, `notes`, `idempotencyKey`.

Pago deuda: `accountId`, `amount`, `paidAt`, `reference`, `notes`, `idempotencyKey`. Reversión: `reason` obligatorio.

Filtros de movimientos: `q`, `type`, `direction`, `accountId`, `payableId`, `categoryId`, `currency`, `dateFrom`, `dateTo`, `page`, `limit` (máximo 100). Deudas: `q`, `status`, `currency`, `dueBefore`, `page`, `limit`. Resumen: `dateFrom`, `dateTo`; defecto mes actual. Historial de cuenta/deuda se consulta filtrando movimientos. Estados/historial de cheque se incluyen en GET checks.

## Migraciones

- `20261223000500_etapa6_finanzas`: enums, cuentas, categorías predeterminadas, transferencias, campos financieros y vínculos, deudas, cheques y arqueos. Se conservó la migración parcial que ya estaba aplicada.
- `20261223000600_etapa6_integridad`: medio de pago, teléfono del acreedor, tabla de idempotencia y triggers de integridad/inmutabilidad. No recalcula ni genera movimientos históricos.

Aplicar con `npx prisma migrate deploy`, generar cliente y ejecutar seed de permisos. Respaldar antes de desplegar. No usar `db push`, reset ni migraciones destructivas sobre la base operativa.

## Pruebas reproducibles

Desde `backend`: `npm run build`, `npm test` (72 verificaciones contra PostgreSQL independiente). Desde `frontend`: `npm install`, `npx playwright install chromium`. Luego desde backend: `npm run test:browser` (las 72 + 6 pruebas de Chromium).

El harness recrea solo `sf_motos_intelligence_test`, levanta API en 3002, aísla credenciales/limitadores/archivos y apaga procesos de prueba. Navegador usa frontend 3003 y `.next-e2e`, nunca la API operativa. Las suites nuevas rechazan ejecución fuera de esa base. No correr harness simultáneos. Los smoke de Etapa 5 ahora son automatizados y conservan fixtures para comparar un snapshot exacto de ventas/pagos/cuotas/imputaciones/motos/cheques antes y después de Etapa 6.

Cobertura: apertura y cuentas, Decimal ARS/USD, ingresos/egresos, transferencias simultáneas y rollback, fondos insuficientes, reintentos idénticos concurrentes, conflicto de claves, deudas/pagos parciales/sobrepagos/reversiones, cartera/acreditación/rechazo/débito, turnos/cierres, adjuntos protegidos, permisos/auditoría, triggers de inmutabilidad, consistencia total de saldos y corte histórico.

Chromium: alta de cuentas, ingresos/egresos/búsqueda, transferencia, deuda/pago parcial, cheque/deposito/acreditación y arqueo/cierre. Comprueba 360/390/1440 px, ausencia de desborde horizontal, errores JS y errores HTTP financieros inesperados.

## Resultado de entrega local

- 72/72 pruebas PostgreSQL y 6/6 flujos Chromium aprobados; incluyen las 39 pruebas anteriores.
- Compilaciones NestJS y Next.js de producción aprobadas, con chequeo de tipos.
- Migraciones aplicadas y seed de permisos actualizado en la base local.
- Comparación exacta antes/después del despliegue: 6 ventas, 6 pagos, 13 motos y 5 clientes conservados; sin crear cuentas ni movimientos retrospectivos en la base operativa.
- Respaldo previo local: `C:\Users\Agustin\AppData\Local\Temp\opencode\sf-motos-pre-etapa6.dump` (privado, fuera del repositorio).
- Servicios de desarrollo: frontend `http://localhost:3000`, API `http://localhost:3001/api`; salud informa `etapa-6`.

### Pendientes deliberados y límites

- Etapa 7 requiere autorización. No se implementó la integración de ventas, cobranzas, compras o reversión comercial con caja.
- WhatsApp: solo datos para avisos futuros (acreedor/contacto/proveedor, vencimiento, estado, moneda, pendiente). No hay mensajes, cron ni proveedor conectado.
- Descubierto bancario no configurado: ninguna cuenta puede quedar negativa. Sin cambio de monedas ni valuación de ARS/USD.
- Consulta inicial de deudas evalúa estados al leer y filtra antes de paginar; adecuada para el volumen local, deberá optimizarse por SQL al crecer. Historial de cuenta/deuda en el diálogo muestra los últimos 100; la API y pantalla general permiten paginar el resto.
- Auditoría de dependencias frontend detectó avisos heredados de PostCSS transitivo de Next 15 (1 alto y 1 moderado). No se hizo una migración mayor automática a Next 16; requiere una actualización de dependencias evaluada aparte. Prisma advierte sobre su futura configuración en Prisma 7; no afecta la ejecución actual.
