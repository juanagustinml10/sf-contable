import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as fs from 'fs';
import * as path from 'path';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(path.resolve(__dirname, '../.env'));

const prisma = new PrismaClient();

const PERMISSIONS = [
  { code: 'users.read', name: 'Ver usuarios', module: 'users', description: 'Listar y ver usuarios.' },
  { code: 'users.write', name: 'Gestionar usuarios', module: 'users', description: 'Crear, editar, activar/desactivar y restablecer contraseñas.' },
  { code: 'roles.read', name: 'Ver roles', module: 'users', description: 'Ver roles y permisos.' },
  { code: 'clients.read', name: 'Ver clientes', module: 'clients', description: 'Ver clientes y fichas.' },
  { code: 'clients.write', name: 'Gestionar clientes', module: 'clients', description: 'Crear y editar clientes.' },
  { code: 'clients.manage_access', name: 'Gestionar acceso portal cliente', module: 'clients', description: 'Generar/regenerar códigos de acceso del portal.' },
  { code: 'suppliers.read', name: 'Ver proveedores', module: 'suppliers', description: 'Ver proveedores, agencias y sus fichas.' },
  { code: 'suppliers.write', name: 'Gestionar proveedores', module: 'suppliers', description: 'Crear, editar y archivar proveedores y agencias.' },
  { code: 'motorcycles.read', name: 'Ver motos', module: 'motorcycles', description: 'Ver catǭlogo interno y fichas de motos.' },
  { code: 'motorcycles.write', name: 'Gestionar motos', module: 'motorcycles', description: 'Registrar, editar, reservar y archivar motos del catǭlogo interno.' },
  { code: 'audit.read', name: 'Ver auditoría', module: 'audit', description: 'Ver registros de auditoría.' },
  { code: 'dashboard.read', name: 'Ver dashboard', module: 'dashboard', description: 'Ver panel principal.' },
  // Permisos reservados para etapas siguientes (se asignan por rol desde ya)
  { code: 'sales.read', name: 'Ver ventas', module: 'sales', description: 'Ver ventas y operaciones comerciales.' },
  { code: 'sales.write', name: 'Gestionar ventas', module: 'sales', description: 'Registrar y editar ventas.' },
  { code: 'finance.read', name: 'Ver finanzas', module: 'finance', description: 'Ver movimientos y reportes financieros.' },
  { code: 'finance.write', name: 'Gestionar finanzas', module: 'finance', description: 'Registrar movimientos financieros.' },
  { code: 'finance.accounts.read', name: 'Ver cuentas financieras', module: 'finance', description: 'Ver cuentas financieras y saldos.' },
  { code: 'finance.accounts.write', name: 'Gestionar cuentas financieras', module: 'finance', description: 'Crear y administrar cuentas financieras.' },
  { code: 'finance.movements.read', name: 'Ver movimientos financieros', module: 'finance', description: 'Ver ingresos, egresos y transferencias.' },
  { code: 'finance.movements.write', name: 'Registrar movimientos financieros', module: 'finance', description: 'Registrar ingresos, egresos, transferencias y reversiones.' },
  { code: 'finance.payables.read', name: 'Ver cuentas por pagar', module: 'finance', description: 'Ver deudas y obligaciones.' },
  { code: 'finance.payables.write', name: 'Gestionar cuentas por pagar', module: 'finance', description: 'Registrar deudas y pagos.' },
  { code: 'finance.checks.read', name: 'Ver cheques', module: 'finance', description: 'Ver cheques recibidos y emitidos.' },
  { code: 'finance.checks.write', name: 'Gestionar cheques', module: 'finance', description: 'Registrar y cambiar estados de cheques.' },
  { code: 'finance.exchanges.read', name: 'Ver cambio de monedas', module: 'finance', description: 'Consultar operaciones cambiarias, cotizaciones históricas y su estado.' },
  { code: 'finance.exchanges.write', name: 'Registrar cambio de monedas', module: 'finance', description: 'Registrar compras/ventas de moneda, transferencias propias y reversiones.' },
  { code: 'finance.cash_audits.read', name: 'Ver arqueos de caja', module: 'finance', description: 'Ver arqueos y diferencias de caja.' },
  { code: 'finance.cash_audits.write', name: 'Realizar arqueos de caja', module: 'finance', description: 'Registrar cierres y arqueos de caja.' },
  { code: 'config.read', name: 'Ver configuración', module: 'config', description: 'Ver configuración del sistema.' },
  { code: 'config.write', name: 'Gestionar configuración', module: 'config', description: 'Modificar configuración del sistema.' },
];

const ROLES: Array<{ code: string; name: string; description: string; permissions: string[] }> = [
  {
    code: 'ADMIN',
    name: 'Administrador',
    description: 'Acceso completo al sistema.',
    permissions: PERMISSIONS.map((p) => p.code),
  },
  {
    code: 'EMPLEADO',
    name: 'Empleado',
    description: 'Acceso a operaciones comerciales y financieras según permisos asignados.',
    permissions: [
      'dashboard.read',
      'clients.read', 'clients.write', 'clients.manage_access',
      'suppliers.read', 'suppliers.write',
      'motorcycles.read', 'motorcycles.write',
      'sales.read', 'sales.write',
      'finance.read', 'finance.write',
      'finance.accounts.read', 'finance.accounts.write',
      'finance.movements.read', 'finance.movements.write',
      'finance.payables.read', 'finance.payables.write',
      'finance.checks.read', 'finance.checks.write',
      'finance.exchanges.read', 'finance.exchanges.write',
      'finance.cash_audits.read', 'finance.cash_audits.write',
    ],
  },
  {
    code: 'CONSULTA',
    name: 'Consulta',
    description: 'Acceso de solo lectura a los módulos autorizados.',
    permissions: ['dashboard.read', 'clients.read', 'suppliers.read', 'motorcycles.read', 'sales.read', 'finance.read', 'finance.accounts.read', 'finance.movements.read', 'finance.payables.read', 'finance.checks.read', 'finance.exchanges.read', 'finance.cash_audits.read'],
  },
];

async function main() {
  console.log('Seeding roles and permissions...');

  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: { name: p.name, module: p.module, description: p.description },
      create: p,
    });
  }

  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description, isSystem: true },
      create: { code: r.code, name: r.name, description: r.description, isSystem: true },
    });

    // Sync permissions idempotently
    const perms = await prisma.permission.findMany({ where: { code: { in: r.permissions } } });
    for (const perm of perms) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
        update: {},
        create: { roleId: role.id, permissionId: perm.id },
      });
    }
    // Remove permissions not in role definition (keeps seed authoritative)
    await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permission: { code: { notIn: r.permissions } } },
    });
  }

  // Bootstrap admin (solo si se proporcionan credenciales y no existe)
  const adminEmail = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  const adminName = process.env.BOOTSTRAP_ADMIN_NAME || 'Administrador SF MOTOS';

  if (adminEmail && adminPassword) {
    const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existing) {
      const adminRole = await prisma.role.findUnique({ where: { code: 'ADMIN' } });
      if (!adminRole) throw new Error('Rol ADMIN no encontrado.');
      const passwordHash = await bcrypt.hash(adminPassword, 12);
      await prisma.user.create({
        data: {
          name: adminName,
          email: adminEmail,
          passwordHash,
          roleId: adminRole.id,
          status: 'ACTIVE',
          passwordChangedAt: new Date(),
        },
      });
      console.log(`Admin inicial creado: ${adminEmail}`);
    } else {
      console.log(`Admin inicial ya existe: ${adminEmail} (sin cambios)`);
    }
  } else {
    console.log('BOOTSTRAP_ADMIN_EMAIL/PASSWORD no configurados. Se omitió creación de admin inicial.');
  }

  console.log('Seed completado.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
