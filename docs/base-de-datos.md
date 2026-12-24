# Base de datos — SF MOTOS Intelligence

Estado actual: [Etapa 7 — migraciones e integración](etapa7-integracion.md). Las verificaciones históricas de abajo corresponden a etapas anteriores.

> Fuente de verdad: `backend/prisma/schema.prisma`  
> Motor: **PostgreSQL** · Base de datos independiente: `sf_motos_intelligence`  
> Migraciones versionadas hasta `20261223000700_etapa7_integracion`.
> Base de pruebas separada: `sf_motos_intelligence_test` (gestionada por `backend/scripts/run-integration.mjs`)  
> ORM: Prisma 6 · IDs: `UUID` (`@db.Uuid`) · Montos: `Decimal(14,2)` / `Decimal(14,6)` · Monedas: `ARS` / `USD`.

## Verificación real

Etapa 7 incorpora `MotorcycleCost`, `OperationReconciliation`, `Payment.purpose/targetInstallmentId`, `AccountPayable.purchaseId` y `Check.payableId`. Los índices parciales de SQL limitan una venta activa por unidad y un ingreso de cobro por pago. Conciliaciones, costos y libro conservan triggers de inmutabilidad. La migración no crea dinero histórico; se verifican hashes de registros y saldos antes/después con `backend/scripts/financial-state.mjs`.

- Migración aplicada con `npx prisma migrate deploy`.
- Cliente generado con `npx prisma generate`.
- Seed idempotente ejecutado con `npx prisma db seed` (roles, permisos y administrador inicial).
- Conexión verificada por `GET /api/health` y por las pruebas de integración (`npm test`).

## Entidades implementadas

### Identidad, control de acceso y auditoría
- **Role**, **Permission**, **RolePermission**: roles `ADMIN`, `EMPLEADO`, `CONSULTA` y permisos granulares (`users.*`, `clients.*`, `suppliers.*`, `motorcycles.read/write`, `sales.*`, `finance.*`, `config.*`, `audit.read`, `dashboard.read`). `ADMIN` tiene todos los permisos.
- **User**: credenciales hasheadas, `status`, contador de intentos fallidos, `lockedUntil`, `lastLoginAt`, `passwordChangedAt`.
- **Session**: `tokenHash` único, `csrfTokenHash`, `expiresAt`, `revokedAt`, IP/UA, `lastSeenAt`.
- **ClientSession**: sesión independiente del portal, `tokenHash`, `csrfTokenHash`, expiración y revocación.
- **AuditLog**: `actorUserId`, `actorType`, `action`, `entityType`, `entityId`, `summary`, `before`, `after`, `metadata`, IP/UA y fecha. Sin contraseñas, códigos ni tokens.
- **SystemSetting**: parámetros configurables (recargos, financiación, cotización USD pendientes).

### Clientes (Etapa 3)
- **Client**: `publicCode` legible, `accessCodeHash` (HMAC-SHA256 con pepper), `accessCodeActive`, `accessCodeVersion`, `accessCodeLastGeneratedAt`, `accessCodeFailedAttempts`, `accessCodeLockedUntil`, `documentNumber` (`NOT NULL` + único, DNI normalizado de 7-10 dígitos), `firstName`, `lastName`, `phone`, `address`, `email` opcional, `status` y `archivedAt`.
  - El código numérico de 12 dígitos **no se almacena en texto plano**, es independiente del ID interno y se entrega una sola vez.
  - El archivado marca `status = INACTIVE`, registra `archivedAt`, revoca el código y cierra sesiones sin borrar historial.

### Catálogo interno de motos (Etapa 4)

La migración `20261223000300_etapa4_integridad` agrega una secuencia para el código interno `MOT-`, inicializada a partir del mayor código existente. Los índices únicos de chasis y motor ignoran mayúsculas y espacios en los extremos, conservando los valores originales. Si otra instalación ya contiene duplicados con ese criterio, deben conciliarse antes de aplicar la migración. Las escrituras del catálogo y su auditoría quedan en la misma transacción.

- **Motorcycle**: una fila por unidad individual. `internalCode` único generado automáticamente (`MOT-00001`), marca/modelo obligatorios, año/color/cilindrada/placa/chasis/motor opcionales (chasis, motor y placa únicos cuando se registran), `condition`, `status` (`AVAILABLE`, `RESERVED`, `SOLD`, `INACTIVE`), `purchasePrice` opcional (`null` = costo desconocido, nunca asumido como cero), `salePrice` de referencia obligatorio, `currency` (`ARS`/`USD`), `entryDate`, `supplierId` opcional, `photoPath`, `notes` y `archivedAt`.
  - El estado `SOLD` no se fija manualmente: se reserva para una futura venta confirmada; `Sale.motorcycleId` es único para impedir ventas duplicadas.
  - `Sale` conserva `listPrice` (precio de catálogo al momento de la venta) y `finalPrice` (precio acordado), independientes del precio de referencia actual.
  - El ingreso/edición de motos no crea `Purchase`, `AccountPayable` ni `FinancialMovement`; `Purchase` y `FinancialMovement.motorcycleId` quedan preparados para compras pagadas, parciales, a crédito y stock inicial en etapas posteriores.
  - Las fotografías se guardan fuera de `public/` (`backend/storage/motorcycles`) y se sirven únicamente por `GET /api/motorcycles/:id/photo` con sesión admin y permiso `motorcycles.read`.
- **Purchase**: compras a proveedor y/o unidad, monto y moneda original. `funding` y `initialPaidAmount` son opcionales para conservar registros previos. Admiten pago total, parcial, crédito y stock inicial. Para una compra parcial, el saldo inicial será `totalAmount - initialPaidAmount`. El stock inicial se registra sin importe pagado por el sistema.
- **Sale**: `saleNumber`, cliente + moto (única), `listPrice`, `finalPrice`, `downPayment`, `financedAmount`, `installmentsCount`, `type`, `status`, moneda, usuario creador.
- **SaleInstallment**: número, vencimiento, monto, `paidAmount`, `surchargeAmount` (configurable), `totalAmount`, moneda, `status`.
- **Payment**: recibo, método, monto/moneda, `idempotencyKey` única, usuario registrador.
- **PaymentAllocation**: imputación many-to-many entre pago y cuotas.

### Proveedores y finanzas
- **Supplier** (Etapa 3): `name` (razón social), `cuit` opcional y único cuando se informa, `phone`, `address`, `email`, `contactName`, `notes`, `isActive` y `archivedAt`. El archivado conserva todo el historial.
- **AccountPayable** (estructura prevista para la integración financiera): deuda con pagos parciales y estados; la ficha del proveedor ya lee compras y cuentas por pagar reales si existieran, sin lógica financiera operativa todavía.
- **FinancialAccount**: `CASH`/`BANK`/`WALLET`, moneda, `initialBalance`, activo.
- **FinancialMovement**: libro de movimientos con `type`, `direction`, `status`, monto/moneda, cuenta, `idempotencyKey` única, `reversalOfId` único para reversiones y vínculos opcionales a `sale`, `payment`, `payable`, `motorcycle`, `exchange`, `check`.
- **Receipt**: comprobantes (número único, tipo, entidad, monto/moneda, archivo).
- **CashAudit**: arqueo (saldo esperado, contado, diferencia).
- **Check**: `RECEIVED`/`ISSUED`, estados `PENDING`/`DEPOSITED`/`CLEARED`/`REJECTED`/`CANCELED`/`DELIVERED`, vencimiento y cuenta.
- **ExchangeOperation**: cuentas origen/destino, montos, `exchangeRate Decimal(14,6)`, comisión y estado.
- **Notification**: cola/historial (WhatsApp futuro) por cliente, plantilla, payload, estado y programación.

## Relaciones principales

- `Role 1..N User` · `Role N..M Permission` (vía `RolePermission`)
- `User 1..N Session` · `User 1..N AuditLog`
- `Client 1..N ClientSession` · `Client 1..N Sale` · `Client 0..N Notification`
- `Supplier 0..N Motorcycle` · `Motorcycle 0..1 Sale` · `Motorcycle 0..N Purchase` · `Motorcycle 0..N FinancialMovement`
- `Sale 1..N SaleInstallment` · `Sale 1..N Payment`
- `Payment 1..N PaymentAllocation N..1 SaleInstallment`
- `Supplier 1..N AccountPayable` · `Supplier 0..N Purchase`
- `FinancialAccount 1..N FinancialMovement` · `FinancialAccount 0..N Check`
- `Payment 0..N FinancialMovement` · `AccountPayable 0..N FinancialMovement`
- `ExchangeOperation 0..N FinancialMovement` · `Check 0..N FinancialMovement`
- `FinancialMovement 0..1 FinancialMovement` (reversión vía `reversalOfId`)

## Índices y restricciones

- Claves primarias UUID, foráneas con integridad referencial y `onDelete: Cascade` solo donde corresponde (sesiones, permisos de rol, imputaciones).
- Únicos: `email`, `Role.code`, `Permission.code`, `Client.documentNumber` (Etapa 3), `publicCode`, `accessCodeHash`, `tokenHash`, `Supplier.cuit` (cuando no es nulo), `saleNumber`, `receiptNumber`, `internalCode`, placa/chasis/motor de motos, `Payment.idempotencyKey`, `FinancialMovement.idempotencyKey`, `FinancialMovement.reversalOfId`, `SaleInstallment(saleId, number)`, `RolePermission(roleId, permissionId)`.
- Índices compuestos por búsqueda y reporte: `(lastName, firstName)`, `(brand, model)`, `(status)`, `(occurredAt)`, `(accountId, occurredAt)`, `(type)`, `(supplierId)`, `(dueDate)`, `(entityType, entityId)`, `(createdAt)`.

## Reglas de integridad financiera (bases preparadas)

1. **Montos Decimal**, nunca float; se conserva importe y moneda original de cada operación.
2. **Saldo disponible** = saldo inicial + movimientos `CONFIRMED` de la cuenta (nunca edición directa de saldo).
3. **Idempotencia** en pagos y movimientos mediante `idempotencyKey` única.
4. **Reversiones** de movimientos confirmados mediante un nuevo movimiento `REVERSAL` vinculado por `reversalOfId`.
5. **Transferencias entre cuentas propias:** par `INTERNAL_TRANSFER_OUT` / `INTERNAL_TRANSFER_IN`, sin impacto en ingresos ni egresos operativos.
6. **Cheques pendientes:** no generan movimiento bancario hasta `DEPOSITED`/`CLEARED`; no se confunden con dinero disponible.
7. **Capital invertido** se deriva de compras/unidades en stock; **cuentas por cobrar** de cuotas pendientes; **cuentas por pagar** de `AccountPayable`.

## Configuración pendiente (sin reglas definitivas)

- Recargos por cuotas vencidas (`SaleInstallment.surchargeAmount` preparado).
- Modalidad de financiación (`Sale.installmentsCount`, `Sale.financedAmount` preparados).
- Cotización de dólares (`ExchangeOperation.exchangeRate` y `SystemSetting` preparados).
# Actualización Etapa 6

Migraciones `20261223000500_etapa6_finanzas` y `20261223000600_etapa6_integridad`: categorías, transferencias, extensiones de cuentas/deudas/cheques/arqueos, `FinancialOperation` y triggers de libro inmutable, moneda, saldo, identidad de cuenta y cierre inmutable. Los saldos actuales se derivan del libro; apertura no se suma dos veces. Sin backfill comercial. Ver [detalles de Etapa 6](etapa6-finanzas.md).
# Estado actual

Ver [Etapa 6 — esquema, migraciones y conciliación](etapa6-finanzas.md). Las secciones históricas siguientes documentan la base anterior; no implican que las finanzas manuales sigan pendientes.
