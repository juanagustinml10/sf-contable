# SF MOTOS Intelligence — Gestión empresarial

Sistema web de gestión empresarial, administrativa y financiera para **SF MOTOS**.  
Proyecto independiente (no reutiliza repositorio, base de datos ni infraestructura de la página comercial).

## Estado del proyecto

**Etapa 9: portal del cliente.** Interfaz móvil e independiente para consultar estado de cuenta con el código privado de 12 dígitos: resumen por moneda, motos con foto y progreso de financiación, cuotas con estados y recargos registrados, historial de pagos con cheques pendientes diferenciados, recibos internos descargables y contacto de WhatsApp configurable. Sin pagos online ni mensajes automáticos. Ver [portal de Etapa 9](docs/etapa9-portal.md), [navegación secundaria administrativa](docs/navegacion-secundaria.md), [Etapa 8](docs/etapa8-cambio-monedas.md) y [base financiera](docs/etapa6-finanzas.md).

**Sin importación retrospectiva:** los históricos requieren conciliación administrativa explícita en `/conciliacion`, sin alterar el libro existente. El stock inicial no produce egresos ni deudas. El cambio ARS/USD es exclusivamente manual: sin cotizaciones externas ni conversiones automáticas. Sin intereses automáticos ni IA. **Etapa 10 no iniciada; requiere autorización.**

## Tecnologías

- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS, shadcn/ui (patrón de componentes), Recharts, Lucide React.
- **Backend:** NestJS 10, TypeScript.
- **Base de datos:** PostgreSQL 18 (independiente, `sf_motos_intelligence`).
- **ORM / migraciones:** Prisma 6; migraciones versionadas hasta `20261226000900_etapa9_portal`, sin contabilización histórica automática.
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
npm test               # compila y ejecuta Etapas 2 a 9 SOLO en la BD de pruebas
npm run test:browser   # las mismas suites + Chromium móvil/escritorio (frontend de prueba en 3003)
npm run test:direct    # ejecuta suites contra un backend ya activo (TEST_API_BASE)
```

> `npm test` usa exclusivamente `sf_motos_intelligence_test` (la recrea), credenciales, limitadores y archivos aislados. Incluye todas las regresiones anteriores y las suites de Etapa 8 y Etapa 9. Los contratos de las pruebas antiguas de «sin integración» se actualizaron al nuevo impacto contable autorizado, sin omitir sus flujos. `npm run test:browser` añade Chromium móvil/escritorio para Etapas 6, 7, rediseño administrativo con navegación secundaria, y Etapas 8 y 9 (portal del cliente). Instalar antes Chromium desde `frontend` con `npx playwright install chromium`. No ejecutar dos harness simultáneamente.

## Endpoints disponibles (Etapas 2, 3 y 4)

Los endpoints financieros, permisos y contratos de la Etapa 6 se detallan en [docs/etapa6-finanzas.md](docs/etapa6-finanzas.md#api).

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
| GET | `/api/suppliers/:id` | Ficha integrada: compras, totales por moneda, pagos, deuda y vencimientos | `suppliers.read` |
| POST | `/api/suppliers` | Crear proveedor (CUIT opcional y único) | `suppliers.write` |
| PATCH | `/api/suppliers/:id` | Editar proveedor | `suppliers.write` |
| POST | `/api/suppliers/:id/archive` | Archivar sin borrar historial | `suppliers.write` |
| POST | `/api/suppliers/:id/restore` | Reactivar proveedor | `suppliers.write` |
| POST | `/api/client-auth/login` | Ingreso al portal por código de 12 dígitos | público + rate limit IP |
| POST | `/api/client-auth/logout` | Cierre de sesión cliente | sesión cliente + CSRF |
| GET | `/api/client-auth/me` | Datos personales reales del cliente autenticado | sesión cliente |
| GET | `/api/client-auth/summary` | Operaciones, cuotas, pagos y deuda reales del cliente autenticado | sesión cliente |
| GET | `/api/motorcycles` | Listar/buscar/filtrar/paginar motos (`q`, `status`, `supplierId`, `page`, `limit`) e indicadores globales | `motorcycles.read` |
| POST | `/api/motorcycles` | Ingresar unidad y adquisición; stock inicial sin egreso | `motorcycles.write` + permisos financieros para compras |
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
- Dashboard mantiene **datos de demostración claramente etiquetados**; el portal del cliente muestra exclusivamente sus operaciones, cuotas, pagos y deuda reales.
- `/motos` y `/motos/[id]` son mobile-first (tarjetas en móvil, tabla en escritorio), con botón principal «Ingresar moto», buscador, filtros, estados diferenciados por color y alerta visible de unidades con costo de adquisición desconocido.

## Reglas financieras vigentes

- Importes `Decimal(14,2)` y `Decimal(14,6)` para cotizaciones; monedas `ARS`/`USD` conservadas por operación.
- `FinancialMovement` es inalterable por triggers PostgreSQL. `reversalOfId` único enlaza contrapartidas; el estado mostrado `REVERSED` se deriva del vínculo, no de editar el original. `FinancialOperation` conserva idempotencia, huella de solicitud y respuesta en la misma transacción.
- Separación entre efectivo disponible, capital invertido en motos, cuentas por cobrar y por pagar; cheques pendientes no computan como dinero bancario disponible; transferencias entre cuentas propias no son ingresos ni egresos operativos.
- Pendientes de configuración definitiva: recargos por cuotas vencidas, modalidad de financiación y cotización USD (modelados como campos/`SystemSetting`, sin reglas hardcodeadas).

## Operación integrada y próximos pasos

- Las ventas y cobros requieren cuenta compatible e idempotencia persistente. El cheque ingresa a cartera; la deuda se reduce al acreditarse en banco.
- Adquisición: seleccionar stock inicial, pagada, parcial o a crédito. Compra con deuda genera una obligación; pagarla produce un solo egreso.
- Históricos: conciliar cuenta, evidencia y tratamiento (apertura, movimiento existente o faltante confirmado). Nunca volver a ingresar dinero ya incluido.
- La anulación de venta exige revertir primero los pagos; libera la unidad conservando todas las operaciones anteriores.
- Etapa 8 permanece fuera de alcance hasta autorización expresa.
