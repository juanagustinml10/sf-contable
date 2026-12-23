import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../../common/security/password.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const users = await this.prisma.user.findMany({
      include: { role: true },
      orderBy: [{ createdAt: 'asc' }],
    });
    return users.map((u) => this.serialize(u));
  }

  async listRoles() {
    return this.prisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateUserDto, actorId: string, ip?: string | null, ua?: string | null) {
    const email = dto.email.trim().toLowerCase();
    await this.ensureEmailAvailable(email);
    const role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
    if (!role) throw new BadRequestException('El rol seleccionado no existe.');

    const passwordHash = await hashPassword(dto.password);
    const user = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email,
        passwordHash,
        roleId: role.id,
        status: 'ACTIVE',
        passwordChangedAt: new Date(),
      },
      include: { role: true },
    });

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user.id,
      summary: `Usuario creado: ${user.email}`,
      after: { id: user.id, name: user.name, email: user.email, role: role.code, status: user.status },
      ipAddress: ip,
      userAgent: ua,
    });

    return this.serialize(user);
  }

  async update(id: string, dto: UpdateUserDto, actorId: string, ip?: string | null, ua?: string | null) {
    const existing = await this.prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!existing) throw new NotFoundException('Usuario no encontrado.');

    const data: Prisma.UserUpdateInput = {};
    const before: any = { name: existing.name, email: existing.email, role: existing.role.code, status: existing.status };
    const after: any = { ...before };

    if (dto.name !== undefined) {
      data.name = dto.name.trim();
      after.name = data.name;
    }
    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== existing.email) {
        await this.ensureEmailAvailable(email, id);
        data.email = email;
        after.email = email;
      }
    }
    if (dto.roleId !== undefined && dto.roleId !== existing.roleId) {
      const role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
      if (!role) throw new BadRequestException('El rol seleccionado no existe.');
      await this.ensureNotDemotingLastActiveAdmin(existing, role.code, existing.status);
      data.role = { connect: { id: role.id } };
      after.role = role.code;
    }
    if (dto.status !== undefined && dto.status !== existing.status) {
      if (dto.status === 'INACTIVE') {
        await this.ensureNotDeactivatingLastActiveAdmin(existing);
      }
      data.status = dto.status;
      after.status = dto.status;
    }

    const updated = await this.prisma.user.update({ where: { id }, data, include: { role: true } });

    // Si se desactiva o cambia rol, revocar sesiones.
    if (existing.status !== updated.status || existing.roleId !== updated.roleId || (dto.email && dto.email !== existing.email)) {
      await this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }

    const action = existing.status !== updated.status
      ? (updated.status === 'ACTIVE' ? 'USER_ACTIVATED' : 'USER_DEACTIVATED')
      : existing.roleId !== updated.roleId ? 'USER_ROLE_CHANGED' : 'USER_UPDATED';

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action,
      entityType: 'User',
      entityId: id,
      summary: `Usuario actualizado: ${updated.email}`,
      before,
      after,
      ipAddress: ip,
      userAgent: ua,
    });

    return this.serialize(updated);
  }

  async resetPassword(id: string, newPassword: string, actorId: string, ip?: string | null, ua?: string | null) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Usuario no encontrado.');

    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { passwordHash, passwordChangedAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
      }),
      this.prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    await this.audit.log({
      actorUserId: actorId,
      actorType: 'ADMIN_USER',
      action: 'USER_PASSWORD_RESET',
      entityType: 'User',
      entityId: id,
      summary: `Contraseña restablecida para: ${user.email}`,
      ipAddress: ip,
      userAgent: ua,
    });

    return { ok: true };
  }

  private async ensureEmailAvailable(email: string, excludeId?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('Ya existe un usuario con ese correo electrónico.');
    }
  }

  private async ensureNotDeactivatingLastActiveAdmin(user: any) {
    if (user.role.code !== 'ADMIN') return;
    const otherActiveAdmins = await this.prisma.user.count({
      where: { status: 'ACTIVE', id: { not: user.id }, role: { code: 'ADMIN' } },
    });
    if (otherActiveAdmins === 0) {
      throw new BadRequestException('No se puede desactivar el último administrador activo.');
    }
  }

  private async ensureNotDemotingLastActiveAdmin(user: any, nextRoleCode: string, nextStatus: string) {
    if (user.role.code !== 'ADMIN') return;
    if (nextRoleCode === 'ADMIN' && nextStatus === 'ACTIVE') return;
    const otherActiveAdmins = await this.prisma.user.count({
      where: { status: 'ACTIVE', id: { not: user.id }, role: { code: 'ADMIN' } },
    });
    if (otherActiveAdmins === 0) {
      throw new BadRequestException('No se puede quitar el rol de administrador al último administrador activo.');
    }
  }

  private serialize(u: any) {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      status: u.status,
      role: { id: u.role.id, code: u.role.code, name: u.role.name },
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
  }
}
