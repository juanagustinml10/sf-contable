# Etapa 9 — Portal del cliente

## Acceso

Se conserva exactamente el mecanismo anterior: código privado numérico de 12 dígitos
generado por la agencia en `/clientes`. No se solicita correo, contraseña ni DNI.
Mantienen sesión HttpOnly con TTL, CSRF propio del portal, limitación de intentos por
IP, validación del estado/bloqueo del cliente y regeneración/revocación que invalidan
las sesiones activas. El acceso administrativo no se comparte con el portal.

`POST /api/client-auth/login` sigue devolviendo el cliente con **datos mínimos**:
`firstName`, `lastName` y `status`. Ya no expone `id`, `publicCode`, DNI, teléfono,
dirección ni fecha de creación.

## Diseño

Interfaz independiente del panel administrativo: sin `admin-shell`, sin barra
lateral ni navegación móvil administrativa. Identidad SF MOTOS (logo, rojo de
marca, tipografía del sistema), prioridad móvil y cuatro pestañas internas:
**Resumen**, **Mis motos**, **Cuotas** y **Pagos**. Botón de actualización manual
además de la automática cada 20 s y al volver a la pestaña.

## Pantalla principal (Resumen)

- Saludo con nombre del cliente.
- Tarjeta oscura por moneda (solo monedas con operaciones): saldo pendiente,
  total abonado, próximo vencimiento y acceso directo a cuotas vencidas con
  importe.
- Listado de motos con miniatura, estado y barra de progreso de financiación.

## Mis motos

Por cada operación: fotografía (si existe), marca/modelo/año, fecha de compra,
precio final acordado, total abonado, anticipo abonado, importe financiado,
cuotas pagadas sobre el total, saldo pendiente y progreso. Compras anuladas se
identifican como tales. Con varias compras, un selector filtra cuotas y pagos.
No se muestran costos de adquisición, ganancias, precios internos ni notas
administrativas.

## Cuotas

Listado ordenado con número, importe, recargos registrados, abonado, saldo,
vencimiento y estado diferenciado: pagada, pendiente, parcialmente pagada y
vencida (con distinción visual «· Vencida»). Solo recargos efectivamente
registrados por la agencia; sin recargos automáticos.

## Pagos

Fecha, importe, moneda, medio de pago y aplicación (anticipo o cuotas). Los
cheques pendientes de acreditación se muestran con su advertencia: no integran
el total abonado ni reducen la deuda hasta acreditarse; un rechazo se informa
sin exponer datos del cheque. Cada pago confirmado permite **ver y descargar un
recibo interno** en HTML (imprimible a PDF desde el navegador) generado desde los
registros reales: número de recibo, cliente, moto, fechas, medio de pago y
aplicación. Sin fotografías de cheques ni datos bancarios.

El recibo aclara que no es factura fiscal y que una reversión posterior lo deja
sin efecto; el enlace deja de existir si el pago se revierte o la venta se anula.

## Contacto

Botón «Contactar con SF MOTOS» → `https://wa.me/<número>`, con número de 10 a 15
dígitos configurado en **Configuración → Contacto del portal de clientes**
(`config.read`/`config.write`, auditado como `PORTAL_SETTINGS_UPDATED`; respaldo
por `AGENCY_WHATSAPP_NUMBER`). Sin chatbot ni mensajes automáticos. Sin pagos
online: los cobros los confirma la administración.

## Seguridad

- Cada cliente ve exclusivamente sus operaciones: todas las consultas parten de
  la sesión, nunca de identificadores del cliente.
- Los recursos usan **referencias HMAC** (`CLIENT_CODE_PEPPER`), no UUID: foto y
  recibo se resuelven solo contra operaciones del propio cliente; una referencia
  ajena o un UUID conocido devuelven 404, y sin sesión, 401.
- Recibos solo de pagos confirmados de ventas confirmadas; fotos solo de motos
  vendidas al cliente, servidas con `no-store` y `X-Content-Type-Options`.
- Respuestas del portal con `Cache-Control: private, no-store`, `Vary: Cookie` y
  `X-Robots-Tag: noindex`; recibo con CSP restrictiva y `Content-Disposition`.
- El portal no expone UUID de ventas/motos/cuotas/pagos, número interno de venta,
  cuentas financieras, número de cheque, banco, comprobantes administrativos,
  `publicCode` ni datos de terceros. La sesión de cliente nunca sirve para la
  API administrativa ni viceversa.
- Sin identificar: `GET /client-auth/me` no entrega `id`.

## API

| Método | Ruta | Permiso |
| --- | --- | --- |
| POST | `/api/client-auth/login` | código privado + límite por IP |
| POST | `/api/client-auth/logout` | sesión cliente + CSRF |
| GET | `/api/client-auth/me` | sesión cliente |
| GET | `/api/client-auth/summary` | sesión cliente |
| GET | `/api/client-auth/operations/:ref/photo` | sesión cliente (solo propias) |
| GET | `/api/client-auth/payments/:ref/receipt` | sesión cliente (solo confirmados propios) |
| GET | `/api/portal-settings` | `config.read` |
| PUT | `/api/portal-settings` | `config.write` |

`summary` responde `totals` por moneda (pendiente, abonado, vencidas con importe,
próximo vencimiento), `contact.whatsappUrl`, `updatedAt` y las secciones
`operations`, `installments`, `payments` y `debts`. Montos con `Prisma.Decimal`.
Los cheques `PENDING_COLLECTION` nunca suman al abonado.

## Actualización automática

Todo sale de la base real: registrar una venta, confirmar/cobrar un pago,
acreditar o rechazar un cheque, revertir un cobro o anular una venta se refleja
en el portal en la siguiente actualización (manual o automática). Sin datos de
demostración. Cliente sin operaciones → estado vacío claro, sin pestañas.

## Navegación secundaria administrativa (mejora incluida)

Ver [docs/navegacion-secundaria.md](navegacion-secundaria.md): pestañas
segmentadas con iconos bajo el título de cada módulo, componente reutilizable
`ModuleHeader`, selección roja SF MOTOS, scroll horizontal propio en móvil y
frases descriptivas innecesarias eliminadas.

## Migración y respaldo

- `20261226000900_etapa9_portal`: solo agrega el valor de auditoría
  `PORTAL_SETTINGS_UPDATED`. No crea cuentas, saldos ni movimientos.
- Respaldo previo: `sf-motos-pre-etapa9.dump` y `sf-motos-pre-etapa9-state.json`
  en el directorio temporal aprobado de OpenCode.

## Verificación

```powershell
cd backend
npm test            # Etapas 2 a 8 + dashboard + Etapa 9 (integración)
npm run test:browser
cd ..\frontend
npm run build
npx tsc --noEmit
node --test test/acceso.browser.mjs
cd ..\backend
node scripts/financial-state.mjs verify "C:\Users\Agustin\AppData\Local\Temp\opencode\sf-motos-pre-etapa9-state.json"
```

**Etapa 10 no iniciada: requiere autorización.**

## Resultado verificado de cierre

- **169/169 pruebas aprobadas**: se reejecutaron las 152 anteriores y se agregaron
  11 integraciones de portal, 5 flujos de navegador de portal y 1 regresión visual
  de navegación secundaria. Harness completo: 161; acceso administrativo/cliente:
  8 adicionales. No se omitieron pruebas anteriores. Sus aserciones de identidad
  se adaptaron a la eliminación intencional de UUID y datos personales innecesarios.
- Se verificaron contado/financiación, anticipo, pagos parciales, cheques pendientes
  y acreditados, reversiones, recibos invalidados, referencias cruzadas entre
  clientes, sesiones administrativa/cliente separadas, revocación/regeneración,
  configuración con permisos/CSRF y escape HTML del recibo.
- Portal con datos y sus cuatro vistas, así como navegación administrativa,
  comprobados en **320, 390, 768 y 1440 px**, sin desborde horizontal. La prueba de
  sincronización recibe un cobro nuevo sin recargar ni pulsar Actualizar; se
  comprobó además la descarga real de un recibo.
- Compilaciones de backend y frontend, `npx tsc --noEmit` en ambos proyectos y
  validación del esquema Prisma: exitosos.
- Para estabilizar las corridas, `npm run test:browser` compila el frontend una
  sola vez en `.next-e2e/verified` y sirve esa compilación en 3003. Los navegadores
  independientes usan directorios de desarrollo propios por proceso. No se debe
  recompilar el mismo backend con un `nest --watch` mientras corre el harness.
- El script de acceso también admite reutilizar esa compilación:
  `$env:TEST_FRONTEND_DIST = '.next-e2e/verified'; node --test test/acceso.browser.mjs`
  desde frontend. Sin la variable, usa desarrollo aislado.
- Snapshot operativo verificado sin cambios financieros: 6 ventas, 6 pagos,
  5 cuotas, 13 motos, 1 cheque, 5 clientes, **0 cuentas**, **0 movimientos** y
  **5 cobros históricos confirmados pendientes de conciliación**. Ningún fixture
  ni número de WhatsApp ficticio se incorporó a la base operativa.
- Frontend en `http://localhost:3000` y backend en
  `http://localhost:3001/api`, con acceso y proxy de health HTTP 200; health
  informa `etapa-9`.
- Capturas: `C:\Users\Agustin\AppData\Local\Temp\opencode\sf-motos-portal-BJvtc1`
  y `sf-motos-redesign-uOKBR3` en el mismo directorio temporal. Log completo:
  `C:\Users\Agustin\AppData\Local\Temp\opencode\etapa9-browser-final.log`.

### Pendientes operativos y límites

- Configurar el número **real** de WhatsApp en Configuración si se desea habilitar
  el botón. No se inventó un contacto de la agencia.
- Los recibos descargados son HTML imprimible a PDF desde el navegador, no PDF
  nativo ni factura fiscal. Una copia ya descargada no puede revocarse remotamente:
  su aviso indica consultar el estado actualizado del pago.
- No se detectaron fallas funcionales bloqueantes en los flujos verificados.
  No se implementaron pagos online, chatbot, mensajes ni recargos automáticos.
