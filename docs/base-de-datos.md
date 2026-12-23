# Base de datos — SF MOTOS Intelligence (Etapa 3)

> Fuente de verdad: `backend/prisma/schema.prisma`  
> Motor: **PostgreSQL** · Base de datos independiente: `sf_motos_intelligence`  
> Migraciones aplicadas: `20261222175506_etapa2_base`, `20261223000100_etapa3_gestion`  
> Base de pruebas separada: `sf_motos_intelligence_test` (gestionada por `backend/scripts/run-integration.mjs`)  
> ORM: Prisma 6 · IDs: `UUID` (`@db.Uuid`) · Montos: `Decimal(14,2)` / `Decimal(14,6)` · Monedas: `ARS` / `USD`.

## Verificación real

- Migración aplicada con `npx prisma migrate deploy`.
- Cliente generado con `npx prisma generate`.
- Seed idempotente ejecutado con `npx prisma db seed` (roles, permisos y administrador inicial).
- Conexión verificada por `GET /api/health` y por las pruebas de integración (`npm test`).

## Entidades implementadas

### Identidad, control de acceso y auditoría
- **Role**, **Permission**, **RolePermission**: roles `ADMIN`, `EMPLEADO`, `CONSULTA` y permisos granulares (`users.*`, `clients.*`, `suppliers.*`, `sales.*`, `finance.*`, `config.*`, `audit.read`, `dashboard.read`). `ADMIN` tiene todos los permisos; se agregaron `suppliers.read` y `suppliers.write`.
- **User**: credenciales hasheadas, `status`, contador de intentos fallidos, `lockedUntil`, `lastLoginAt`, `passwordChangedAt`.
- **Session**: `tokenHash` único, `csrfTokenHash`, `expiresAt`, `revokedAt`, IP/UA, `lastSeenAt`.
- **ClientSession**: sesión independiente del portal, `tokenHash`, `csrfTokenHash`, expiración y revocación.
- **AuditLog**: `actorUserId`, `actorType`, `action`, `entityType`, `entityId`, `summary`, `before`, `after`, `metadata`, IP/UA y fecha. Sin contraseñas, códigos ni tokens.
- **SystemSetting**: parámetros configurables (recargos, financiación, cotización USD pendientes).

### Clientes (Etapa 3)
- **Client**: `publicCode` legible, `accessCodeHash` (HMAC-SHA256 con pepper), `accessCodeActive`, `accessCodeVersion`, `accessCodeLastGeneratedAt`, `accessCodeFailedAttempts`, `accessCodeLockedUntil`, `documentNumber` (`NOT NULL` + único, DNI normalizado de 7-10 dígitos), `firstName`, `lastName`, `phone`, `address`, `email` opcional, `status` y `archivedAt`.
  - El código numérico de 12 dígitos **no se almacena en texto plano**, es independiente del ID interno y se entrega una sola vez.
  - El archivado marca `status = INACTIVE`, registra `archivedAt`, revoca el código y cierra sesiones sin borrar historial.

### Comercial e inventario (estructura lista, lógica en Etapa 3)
- **Motorcycle**: `internalCode`, marca/modelo/año, placa/chasis/motor únicos, `condition`, `status`, `purchasePrice` opcional, `salePrice` obligatorio, `currency`.
- **Purchase**: compras a proveedor y/o unidad, monto y moneda original.
- **Sale**: `saleNumber`, cliente + moto (única), `listPrice`, `finalPrice`, `downPayment`, `financedAmount`, `installmentsCount`, `type`, `status`, moneda, usuario creador.
- **SaleInstallment**: número, vencimiento, monto, `paidAmount`, `surchargeAmount` (configurable), `totalAmount`, moneda, `status`.
- **Payment**: recibo, método, monto/moneda, `idempotencyKey` única, usuario registrador.
- **PaymentAllocation**: imputación many-to-many entre pago y cuotas.

### Proveedores y finanzas
- **Supplier** (Etapa 3): `name` (razón social), `cuit` opcional y único cuando se informa, `phone`, `address`, `email`, `contactName`, `notes`, `isActive` y `archivedAt`. El archivado conserva todo el historial.
- **AccountPayable** (estructura lista para la Etapa 4): deuda con pagos parciales y estados; la ficha del proveedor ya lee compras y cuentas por pagar reales si existieran, sin lógica financiera operativa todavía.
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
- `Motorcycle 0..1 Sale` · `Motorcycle 0..N Purchase`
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
