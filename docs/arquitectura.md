# Arquitectura — SF MOTOS Intelligence

Estado actual: [Etapa 7 — integración comercial y financiera](etapa7-integracion.md), sobre la [base financiera de Etapa 6](etapa6-finanzas.md). Las secciones históricas siguientes describen las etapas anteriores y no reemplazan los contratos actuales.

## Integración actual (Etapa 7)

Ventas y altas de adquisiciones importan `FinanceModule`. Toda escritura comercial con impacto financiero reutiliza `FinanceService.execute()`/`post()`, con el mismo bloqueo asesor, Decimal, validaciones de cuenta, libro inalterable e idempotencia persistida. El ciclo del cheque coordina también pagos/cuotas u obligaciones sin servicios financieros paralelos ni transacciones anidadas. Proveedores y portal leen los registros reales resultantes.

La interfaz comparte `AccountSelect` y `useOperationKey` entre formularios. `/conciliacion` administra orígenes históricos explícitos; `UnitCostForm` vincula costos con egresos existentes o nuevos, sin doble asiento. No hay conversión de monedas ni reglas automáticas de interés. Ver contratos, pruebas y límites en la entrega de Etapa 7.

## Objetivo de la etapa

Implementar el catálogo interno de motos para administración (una unidad por registro), ingreso/edición con precios en Decimal y costo de adquisición opcional, estados disponible/reservada/vendida, búsqueda y filtros, indicadores de capital conocido, ficha individual con historial y fotografías protegidas, sin generar movimientos financieros ni tienda pública. Se conservan la arquitectura, identidad visual y diseño mobile-first de las etapas anteriores.

## Enfoque

- **Monorepo simple:** `frontend` (Next.js) y `backend` (NestJS).
- **Mismo origen para la API:** Next.js reescribe `/api/:path*` hacia `BACKEND_API_URL`, evitando CORS complejos y manteniendo cookies `HttpOnly` same-origin.
- **Separación por capas y dominio:** guards, decoradores y utilidades de seguridad en `src/common`; módulos de negocio en `src/modules`.
- **Datos demostrativos aislados** en `frontend/src/lib/demo-data.ts` (dashboard); el portal del cliente consume únicamente datos reales y muestra secciones vacías hasta que existan operaciones financieras reales.

## Frontend (Next.js App Router)

### Capas
- `src/app/`: rutas y composición de pantallas.
- `src/components/auth/`: `AuthProvider` (sesión admin y cliente, `can(permission)`) y guards (`AdminGuard`, `AdminPermissionGuard`, `ClientGuard`).
- `src/lib/api.ts`: `apiFetch` con `credentials: "include"` y header `x-csrf-token` leído de cookie no HttpOnly.
- `src/lib/navigation.ts`: navegación y permisos requeridos por ruta.
- `src/components/ui/`: primitives reutilizables (patrón shadcn/ui).
- `src/components/layout/`: shell administrativo (sidebar, header, marca).
- `src/components/dashboard/`: bloques visuales del dashboard.
- `src/components/shared/`: mensajes de estado, estados vacíos, paginación y banner de código de acceso.
- `src/components/clients/`, `suppliers/` y `motorcycles/`: diálogos de alta/edición simples y adaptados a móvil.
- `src/types/`: tipos compartidos de UI.

### Rutas funcionales (Etapas 3 y 4)
- `/acceso`: login administrativo (correo + contraseña) y acceso de cliente (código de 12 dígitos), sin código en URL ni `localStorage`.
- `/portal/estado-cuenta`: portal protegido por `ClientGuard`, datos personales reales del cliente autenticado y secciones financieras vacías (`/client-auth/summary`), sin saldos demostrativos.
- `/(admin)/dashboard`: dashboard protegido por `AdminGuard`, datos demostrativos etiquetados.
- `/(admin)/usuarios`: alta, edición, cambio de rol, activación/desactivación y restablecimiento de contraseña.
- `/(admin)/clientes` y `/(admin)/clientes/[id]`: búsqueda/filtros/paginación, alta/edición, ficha con motos/operaciones/totales/vencimientos reales, archivado/reactivación y regeneración/revocación/copia del código.
- `/(admin)/proveedores` y `/(admin)/proveedores/[id]`: búsqueda/filtros/paginación, alta/edición, ficha con secciones preparadas y archivado/reactivación.
- `/(admin)/motos` y `/(admin)/motos/[id]`: catálogo interno mobile-first con «Ingresar moto», buscador, filtros por estado/proveedor, indicadores (disponibles, reservadas, vendidas, capital invertido conocido y unidades con costo desconocido), reserva/liberación, archivado/reactivación y ficha individual con datos, costos, ganancia bruta estimada únicamente si hay base comparable, relaciones preparadas e historial de auditoría.
- Resto de módulos: placeholders protegidos y filtrados por permiso.

### Decisiones UI/UX
- Mobile-first: sidebar en escritorio + navegación compacta con Sheet en móvil; tablas convertidas a tarjetas.
- Estados de carga, validaciones, mensajes de éxito/error y redirecciones según sesión.
- Navegación y botones filtrados por permiso (`can`), con validación real en backend.

## Backend (NestJS)

### Capas
- `src/common/prisma/`: `PrismaService` global (conecta a PostgreSQL real).
- `src/common/guards/`: `AdminSessionGuard`, `PermissionsGuard`, `CsrfGuard`, `ClientSessionGuard`, `ClientCsrfGuard`.
- `src/common/decorators/`: `@Public()`, `@RequirePermissions()`, `@CurrentAdmin()`, `@CurrentClient()`.
- `src/common/security/`: bcrypt, generación/hash de tokens, generador de códigos numéricos, rate limiter.
- `src/modules/audit/`: `AuditService` global para registro centralizado.
- `src/modules/health/`, `auth/`, `users/`, `client-portal/`, `clients/`, `suppliers/`: implementados en Etapas 2 y 3.
- `src/modules/motorcycles/`: implementado en Etapa 4 (DTOs, permisos `motorcycles.read/write`, auditoría, unicidad de chasis/motor/placa, fotos en `backend/storage/motorcycles` servidas con autorización).
- Resto de módulos: esqueletos preparados para etapas posteriores.

### Seguridad implementada
- `ValidationPipe` global con `whitelist` y `forbidNonWhitelisted`, `cookieParser` y CORS configurable.
- Sesiones administrativas: `sfm_admin_session` HttpOnly + `sfm_csrf` no HttpOnly; token hasheado SHA-256 en `Session`; CSRF validado contra `csrfTokenHash`; expiración y revocación.
- Sesiones de cliente: `sfm_client_session` HttpOnly + `sfm_csrf_client`; aisladas de las sesiones administrativas.
- Rate limit por IP en `/api/client-auth/login` (10 intentos / 15 min) y bloqueo por usuario en `/api/auth/login` (5 intentos / 15 min); `RATE_LIMIT_NAMESPACE` opcional aísla corridas de prueba sin modificar el límite operativo.
- Códigos de portal: HMAC-SHA256 con `CLIENT_CODE_PEPPER`, 12 dígitos aleatorios, únicos y no consecutivos; el mecanismo de la Etapa 2 permanece intacto.
- Permisos verificados en cada endpoint (`clients.read/write/manage_access`, `suppliers.read/write`, `motorcycles.read/write`), con ADMIN acceso total. Fotografías de motos validadas por tipo/magic bytes y tamaño (máx. 2 MB), almacenadas fuera de `public/` y servidas solo con sesión y permiso.

## Integración frontend-backend

- `frontend/src/lib/api.ts` centraliza cookies y CSRF; ningún token se guarda en `localStorage` o `sessionStorage`.
- `frontend/next.config.ts` define el rewrite same-origin hacia el backend.
- `backend/scripts/run-integration.mjs` crea la BD de pruebas `sf_motos_intelligence_test`, aplica migraciones y seed con credenciales/pepper de prueba, y ejecuta las suites de Etapa 2, Etapa 3 y Etapa 4 (39 pruebas) contra un backend aislado en `PORT=3002` con su propia carpeta temporal de fotos.

## Principios para la lógica financiera (etapas posteriores)

- **Transaccionalidad:** operaciones críticas en `$transaction`.
- **Auditabilidad:** `AuditLog` con actor, acción, entidad, id, antes/después y metadata sin secretos.
- **Idempotencia:** `idempotencyKey` única en `Payment` y `FinancialMovement`.
- **Reversiones:** movimientos confirmados se corrigen con un movimiento `REVERSAL` vinculado por `reversalOfId`, no con edición arbitraria de saldos.
- **Separación de conceptos:** venta realizada ≠ ingreso cobrado ≠ ganancia ≠ capital disponible ≠ capital invertido en motos; cheques pendientes ≠ dinero bancario disponible; transferencias propias ≠ ingresos/egresos.

## Configuración pendiente (parametrizable)

- Método de cálculo de recargos por mora.
- Modalidad definitiva de financiación.
- Fuente/manejo de cotización USD/ARS.

Estos puntos se modelan en `SystemSetting` y campos preparados, sin reglas hardcodeadas.
# Actualización Etapa 6

El módulo `backend/src/modules/finance` concentra operaciones manuales y expone `FinanceService` para integración futura, aún deshabilitada. Usa transacciones PostgreSQL, bloqueos, Decimal, idempotencia persistente y libro append-only. La UI compartida está en `frontend/src/components/finance/finance-workspace.tsx`. Ver [contratos, seguridad y conciliación](etapa6-finanzas.md).
