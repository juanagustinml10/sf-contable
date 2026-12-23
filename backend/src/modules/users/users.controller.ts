import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { AdminSessionGuard } from '../../common/guards/admin-session.guard';
import { CsrfGuard } from '../../common/guards/csrf.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentAdmin, AdminAuthUser } from '../../common/decorators/current-admin.decorator';

@Controller('users')
@UseGuards(AdminSessionGuard, CsrfGuard, PermissionsGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions('users.read')
  list() {
    return this.usersService.list();
  }

  @Get('roles')
  @RequirePermissions('users.read')
  listRoles() {
    return this.usersService.listRoles();
  }

  @Post()
  @RequirePermissions('users.write')
  create(@Body() dto: CreateUserDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.usersService.create(dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Patch(':id')
  @RequirePermissions('users.write')
  update(@Param('id') id: string, @Body() dto: UpdateUserDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.usersService.update(id, dto, admin.id, req.ip, req.header('user-agent'));
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @RequirePermissions('users.write')
  resetPassword(@Param('id') id: string, @Body() dto: ResetPasswordDto, @CurrentAdmin() admin: AdminAuthUser, @Req() req: Request) {
    return this.usersService.resetPassword(id, dto.newPassword, admin.id, req.ip, req.header('user-agent'));
  }
}
