# SF MOTOS Intelligence — Gestión empresarial

Sistema web de gestión empresarial, administrativa y financiera para **SF MOTOS**.  
Proyecto independiente (no reutiliza repositorio, base de datos ni infraestructura de la página comercial).

## Estado del proyecto

**Etapa 4 implementada y verificada:** catálogo interno de motos exclusivamente administrativo (una unidad por registro), con ingreso/edición, precios en `Decimal`, costo de adquisición opcional, estados disponible/reservada/vendida, búsqueda y filtros, indicadores de capital conocido y costo desconocido, ficha individual con historial, fotografías protegidas y archivado no destructivo. Conserva la Etapa 3 (clientes, proveedores/agencias y portal del cliente aislado) y la base de la Etapa 2 (PostgreSQL real, autenticación, roles/permisos y auditoría).

Los módulos operativos financieros (ventas, financiaciones, cuotas, cobranzas, caja/bancos, cuentas por pagar, cheques, cambio de monedas, reportes, IA y WhatsApp automático) siguen siendo placeholders o muestran datos demostrativos claramente etiquetados; su implementación real corresponde a una etapa posterior y requiere autorización. El ingreso de motos **no genera movimientos financieros ni deudas**; las relaciones con `Sale`, `Purchase`, `AccountPayable` y `FinancialMovement` están preparadas para esas etapas.

## Tecnologías

- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS, shadcn/ui (patrón de componentes), Recharts, Lucide React.
- **Backend:** NestJS 10, TypeScript.
- **Base de datos:** PostgreSQL 18 (independiente, `sf_motos_intelligence`).
- **ORM / migraciones:** Prisma 6 (`20261222175506_etapa2_base`, `20261223000100_etapa3_gestion`, `20261223000200_etapa4_motos`, `20261223000300_etapa4_integridad`).
- **Seguridad:** bcryptjs (12 rounds), cookies HttpOnly + SameSite, CSRF, HMAC-SHA256 para códigos de portal, SHA-256 para tokens de sesión, fotografías validadas y servidas con autorización.

## Estructura del proyecto

```text
SF CONTABLE/
├── frontend/                 # Aplicación web (Next.js, mobile-first)
│   ├── public/               # Logo y assets estáticos
│   ├── src/
│   │   ├── app/              # Rutas (App Router)
│   │   │   ├── acceso/       # Acceso real (admin / cliente)
│   │   │   ├── portal/       # Portal de cliente protegido
│   │   │   └── (admin)/      # Layout y módulos administrativos
│   │   ├── components/
│   │   │   ├── auth/         # AuthProvider y guards
│   │   │   ├── ui/           # Componentes base (shadcn/ui)
│   │   │   ├── layout/       # Sidebar, header, marca
│   │   │   ├── dashboard/    # Componentes del dashboard
│   │   │   ├── motorcycles/  # Diálogo de ingreso/edición de motos
│   │   │   └── shared/       # Componentes reutilizables
│   │   ├── lib/              # apiFetch, navegación, utilidades, datos demo
│   │   └── types/            # Tipos TypeScript
│   ├── .env.example
│   └── package.json
├── backend/                  # API (NestJS)
│   ├── prisma/
│   │   ├── schema.prisma     # Esquema real PostgreSQL
│   │   ├── migrations/       # Migraciones versionadas
│   │   └── seed.ts           # Seed idempotente
│   ├── src/
│   │   ├── common/           # Prisma, guards, decorators, seguridad
│   │   ├── modules/          # health, audit, auth, users, client-portal, clients, suppliers, motorcycles + esqueletos
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── scripts/              # Harness aislado de pruebas de integración
│   ├── test/                 # Suites de integración reales (Etapa 2, Etapa 3 y Etapa 4)
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── arquitectura.md
│   └── base-de-datos.md
├── LOGO SF MOTOS - copia.jpeg
└── README.md
```

## Requisitos previos

- Node.js 20+ (probado con Node 24).
- npm.
- PostgreSQL en ejecución con una base de datos propia `sf_motos_intelligence`.

## Configuración de entorno

Copiar los archivos de ejemplo y completar credenciales reales **solo en los archivos `.env` locales** (ignorados por Git):

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Variables obligatorias en `backend/.env`:

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Cadena de conexión a `sf_motos_intelligence` |
| `CLIENT_CODE_PEPPER` | Secreto para derivar hashes de códigos de portal (generar aleatorio) |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` | Administrador inicial creado por el seed si no existe |
| `CORS_ORIGIN` | Origen permitido (por defecto `http://localhost:3000`) |
| `ADMIN_SESSION_TTL_HOURS`, `CLIENT_SESSION_TTL_HOURS` | Expiración de sesiones |
| `ADMIN_LOGIN_MAX_ATTEMPTS`, `CLIENT_LOGIN_MAX_ATTEMPTS` | Límite de intentos |
| `RATE_LIMIT_NAMESPACE` | Opcional; solo para aislar corridas de prueba del limitador por IP (vacío en operación) |

> No incorporar credenciales reales al repositorio. `.env.example` contiene únicamente marcadores de posición.

## Base de datos e instalación

```powershell
# Crear base de datos (ejemplo con psql en PATH)
createdb -U postgres sf_motos_intelligence

# Backend
cd backend
npm install
npx prisma migrate deploy
npx prisma generate
npx prisma db seed

# Frontend
cd ..\frontend
npm install
```

El seed es idempotente: crea/actualiza roles, permisos y, si se configuraron las variables, el administrador inicial (sin sobrescribir uno existente).

## Ejecución en desarrollo

En dos terminales:

```powershell
# Terminal 1 - Backend (http://localhost:3001/api)
cd backend
npm run start:dev
```

```powershell
# Terminal 2 - Frontend (http://localhost:3000)
cd frontend
npm run dev
```

El frontend hace rewrite de `/api/:path*` hacia `BACKEND_API_URL`, por lo que las cookies de sesión funcionan same-origin sin exponer tokens a JavaScript (`HttpOnly`).

### Verificación rápida

- Frontend: http://localhost:3000 (redirige a `/acceso`)
- Backend health: http://localhost:3001/api/health
- Acceso administrativo inicial: el definido en `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` de tu `backend/.env` local (no incluir credenciales en el repositorio; cambiar en producción)
- Catálogo interno: `/motos` (solo administración; sin tienda pública)
- Portal cliente: crear un cliente en `/clientes` y copiar el código de 12 dígitos mostrado una sola vez; luego ingresar en `/acceso?modo=cliente`.

## Comandos útiles

### Frontend
```powershell
cd frontend
npm run dev      # desarrollo
npm run build    # build de producción
npm run start    # servir build
npm run lint     # lint
```

### Backend
```powershell
cd backend
npm run start:dev      # desarrollo (watch)
npm run build          # compilar
npm run start:prod     # ejecutar dist
npm run prisma:seed    # seed idempotente
npm test               # harness aislado: crea BD de pruebas, levanta backend propio y corre las tres suites
npm run test:direct    # ejecuta suites contra un backend ya activo (TEST_API_BASE)
```

> `npm test` usa la base separada `sf_motos_intelligence_test` (la recrea en cada corrida), credenciales y pepper de prueba, y reinicia el backend con un `RATE_LIMIT_NAMESPACE` distinto por suite. Nunca modifica la base operativa ni debilita el límite real de 10 intentos / 15 min por IP. La prueba 11 de Etapa 2 agota deliberadamente ese límite dentro de su proceso aislado. Ejecuta 39 pruebas (12 de Etapa 2, 12 de Etapa 3 y 15 de Etapa 4). Las fotografías de prueba se guardan en una carpeta temporal independiente.

## Endpoints disponibles (Etapas 2, 3 y 4)

| Método | Ruta | Descripción | Permiso |
| --- | --- | --- | --- |
| GET | `/api/health` | Estado del servicio y conexión | público |
| POST | `/api/auth/login` | Inicio de sesión administrativo | público |
| POST | `/api/auth/logout` | Cierre de sesión | sesión admin + CSRF |
| GET | `/api/auth/me` | Recuperación de sesión | sesión admin |
| GET | `/api/users` | Listar usuarios | `users.read` |
| GET | `/api/users/roles` | Listar roles y permisos | `users.read` |
| POST | `/api/users` | Crear usuario | `users.write` |
| PATCH | `/api/users/:id` | Editar usuario / rol / estado | `users.write` |
| POST | `/api/users/:id/reset-password` | Restablecer contraseña | `users.write` |
| GET | `/api/clients` | Listar/buscar/filtrar/paginar clientes (`q`, `status`, `firstName`, `lastName`, `documentNumber`, `phone`, `page`, `limit`) | `clients.read` |
| GET | `/api/clients/:id` | Ficha: datos, motos, operaciones, totales por moneda y vencimientos reales | `clients.read` |
| POST | `/api/clients` | Crear cliente (DNI único) y generar código portal | `clients.write` |
| PATCH | `/api/clients/:id` | Editar datos personales | `clients.write` |
| POST | `/api/clients/:id/archive` | Archivar sin borrar historial y revocar acceso | `clients.write` |
| POST | `/api/clients/:id/restore` | Reactivar (requiere generar nuevo código para portal) | `clients.write` |
| POST | `/api/clients/:id/access-code` | Regenerar código de 12 dígitos (se muestra una vez) | `clients.manage_access` |
| POST | `/api/clients/:id/access-code/revoke` | Revocar acceso y cerrar sesiones | `clients.manage_access` |
| GET | `/api/suppliers` | Listar/buscar/filtrar/paginar proveedores y agencias | `suppliers.read` |
| GET | `/api/suppliers/:id` | Ficha con secciones preparadas (compras, totales, pagos, deuda y vencimientos) | `suppliers.read` |
| POST | `/api/suppliers` | Crear proveedor (CUIT opcional y único) | `suppliers.write` |
| PATCH | `/api/suppliers/:id` | Editar proveedor | `suppliers.write` |
| POST | `/api/suppliers/:id/archive` | Archivar sin borrar historial | `suppliers.write` |
| POST | `/api/suppliers/:id/restore` | Reactivar proveedor | `suppliers.write` |
| POST | `/api/client-auth/login` | Ingreso al portal por código de 12 dígitos | público + rate limit IP |
| POST | `/api/client-auth/logout` | Cierre de sesión cliente | sesión cliente + CSRF |
| GET | `/api/client-auth/me` | Datos personales reales del cliente autenticado | sesión cliente |
| GET | `/api/client-auth/summary` | Secciones de operaciones/cuotas/pagos/deudas del cliente autenticado (vacías hasta etapas financieras) | sesión cliente |
| GET | `/api/motorcycles` | Listar/buscar/filtrar/paginar motos (`q`, `status`, `supplierId`, `page`, `limit`) e indicadores globales | `motorcycles.read` |
| POST | `/api/motorcycles` | Ingresar unidad individual (código interno automático; sin movimientos financieros) | `motorcycles.write` |
| GET | `/api/motorcycles/:id` | Ficha: datos, costos, ganancia bruta estimada si es comparable, relaciones e historial con valores anteriores y nuevos | `motorcycles.read` |
| PATCH | `/api/motorcycles/:id` | Editar datos y precios de referencia (nunca estado `SOLD`) | `motorcycles.write` |
| GET | `/api/motorcycles/:id/photo` | Fotografía protegida (JPG/PNG/WebP, máx. 2 MiB) | `motorcycles.read` |
| POST | `/api/motorcycles/:id/reserve` | Reservar unidad disponible | `motorcycles.write` |
| POST | `/api/motorcycles/:id/release-reservation` | Liberar reserva | `motorcycles.write` |
| POST | `/api/motorcycles/:id/archive` | Archivar sin perder historial | `motorcycles.write` |
| POST | `/api/motorcycles/:id/restore` | Reactivar como disponible | `motorcycles.write` |

Todos los endpoints administrativos de escritura exigen CSRF (`x-csrf-token`) además de sesión y permiso.

## Roles y permisos

- **ADMIN:** acceso completo, incluido el catálogo interno.
- **EMPLEADO:** `dashboard.read`, `clients.*`, `suppliers.read`, `suppliers.write`, `motorcycles.read`, `motorcycles.write`, `sales.*`, `finance.*`.
- **CONSULTA:** solo lectura (`dashboard.read`, `clients.read`, `suppliers.read`, `motorcycles.read`, `sales.read`, `finance.read`).

Los permisos se validan en el backend en cada endpoint (`AdminSessionGuard` + `CsrfGuard` + `PermissionsGuard`). El frontend filtra navegación y acciones para evitar accesos innecesarios, pero no es la única barrera. Se impide desactivar o quitar el rol al último administrador activo.

## Seguridad y auditoría

- Contraseñas hasheadas con bcrypt (12 rounds); nunca se registran ni se devuelven.
- Tokens de sesión opacos en cookies `HttpOnly`, `SameSite=lax`, `Secure` en producción; solo se guarda `SHA-256(token)` en DB.
- Protección CSRF mediante cookie no HttpOnly y header `x-csrf-token` validado contra hash almacenado en sesión.
- Bloqueo temporal de cuentas administrativas tras intentos fallidos; rate limit por IP en el portal cliente.
- Código privado de cliente: 12 dígitos criptográficos, único, no consecutivo, independiente del ID, almacenado como HMAC-SHA256 con pepper; se entrega una sola vez y nunca aparece en URL, logs ni auditoría.
- `AuditLog` registra autenticación, administración de usuarios, altas/ediciones/archivados/reactivaciones de clientes, proveedores y motos, reservas y liberación de reservas, y regeneración/revocación de códigos, excluyendo contraseñas, códigos y tokens.
- Fotografías de motos: validación de MIME y firma binaria (JPG/PNG/WebP), máximo 2 MB, almacenamiento fuera de `public/` en `backend/storage/motorcycles` y entrega únicamente vía endpoint autorizado (`Cache-Control: private, no-store`).
- El archivado nunca elimina registros vinculados a operaciones financieras: marca `status`/`isActive`, guarda `archivedAt` y revoca sesiones/código en clientes.
- Las sumatorias financieras se agrupan por moneda (`ARS`/`USD`) con `Decimal`; sin operaciones reales se muestran estados vacíos, nunca saldos demostrativos.

## Diseño y UX

- Identidad basada en el logo real de SF MOTOS (`frontend/public/logo-sf-motos.jpeg`).
- Mobile-first: navegación compacta en móvil y sidebar en escritorio, tablas adaptadas a tarjetas.
- Dashboard mantiene **datos de demostración claramente etiquetados**; el portal del cliente muestra únicamente sus datos personales reales y secciones financieras vacías hasta integrar los módulos financieros.
- `/motos` y `/motos/[id]` son mobile-first (tarjetas en móvil, tabla en escritorio), con botón principal «Ingresar moto», buscador, filtros, estados diferenciados por color y alerta visible de unidades con costo de adquisición desconocido.

## Reglas financieras preparadas (sin lógica operativa aún)

- Importes `Decimal(14,2)` y `Decimal(14,6)` para cotizaciones; monedas `ARS`/`USD` conservadas por operación.
- `FinancialMovement` con `idempotencyKey` única, vínculos a origen, `reversalOfId` para reversiones y estados explícitos (`CONFIRMED`, `PENDING`, `VOIDED`, `REVERSED`).
- Separación entre efectivo disponible, capital invertido en motos, cuentas por cobrar y por pagar; cheques pendientes no computan como dinero bancario disponible; transferencias entre cuentas propias no son ingresos ni egresos operativos.
- Pendientes de configuración definitiva: recargos por cuotas vencidas, modalidad de financiación y cotización USD (modelados como campos/`SystemSetting`, sin reglas hardcodeadas).

## Próxima etapa (Etapa 5, pendiente de autorización)

- Ventas seleccionando una moto disponible del catálogo: carga automática del precio de referencia y precio final acordado editable (descuentos/aumentos), conservando ambos valores en el historial sin alterar el precio del catálogo.
- Estado `SOLD` establecido únicamente por venta confirmada; `Sale.motorcycleId` único impide venta duplicada.
- Compras a proveedores: pagadas totalmente (egreso), parcialmente (egreso + deuda), a crédito (cuenta por pagar) y stock inicial (sin egresos duplicados).
- Financiaciones, cuotas, pagos e imputaciones.
- Caja/bancos, movimientos reales, arqueos, cheques, cuentas por pagar y cambio de monedas.
- Auditoría financiera transaccional con reversiones, gastos adicionales por moto, datos financieros reales en dashboard y portal cliente.
- Notificaciones WhatsApp, predicción de flujo de caja, asistente IA, reportes y exportaciones.
