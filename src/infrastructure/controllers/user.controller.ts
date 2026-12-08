import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseFilters,
  UseGuards,
  Patch,
  Param,
  ParseUUIDPipe,
  Body,
  Put,
  Delete,
  ParseEnumPipe,
  Header,
  NotFoundException,
  ParseIntPipe,
} from '@nestjs/common';
import { UserLogicI } from '../../business/user.ports';
import { User } from '../../business/user.model';
import { ClerkAuthGuard } from './guards/clerk-auth.guard';
import { SuperAdminGuard } from './guards/super-admin.guard';
import { UserExceptionFilter } from './user-exception.filter';
import {
  SetLeaderDto,
  TransferUserRoleDto,
  UpdateUserProfileDto,
} from './user.dto';
import {
  EDITABLE_USER_ROLE,
  type EditableRoleCode,
} from '../../business/role-codes';

@Controller('api/v1/users')
@UseGuards(ClerkAuthGuard)
@UseFilters(UserExceptionFilter)
export class UserController {
  constructor(private readonly userLogic: UserLogicI) { }

  @Get()
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.OK)
  async findAll(): Promise<User[]> {
    return await this.userLogic.getUsers();
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  async findMe(@Req() req: { auth: { userId: string } }): Promise<User> {
    const user = await this.userLogic.getCurrentUser(req.auth.userId);

    if (!user) {
      throw new NotFoundException('No se encontró tu perfil en SIGMAS.');
    }

    return user;
  }

  @Patch(':id/deactivate')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async deactivate(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.userLogic.deactivate(id);
  }

  @Patch(':id/reactivate')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async reactivate(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.userLogic.reactivate(id);
  }
  @Patch('roles/transfer')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async transferRole(@Body() dto: TransferUserRoleDto): Promise<void> {
    await this.userLogic.transferRole(
      dto.roleCode,
      dto.currentHolderId,
      dto.nextHolderId,
      dto.reactivateNextHolder,
    );
  }

  @Patch('activities/:activityId/leader')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async setActivityLeader(
    @Param('activityId', ParseIntPipe) activityId: number,
    @Body() dto: SetLeaderDto,
  ): Promise<void> {
    await this.userLogic.setActivityLeader(
      activityId,
      dto.currentLeaderId,
      dto.nextLeaderId,
    );
  }

  @Patch('components/:componentId/leader')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async setComponentLeader(
    @Param('componentId', ParseIntPipe) componentId: number,
    @Body() dto: SetLeaderDto,
  ): Promise<void> {
    await this.userLogic.setComponentLeader(
      componentId,
      dto.currentLeaderId,
      dto.nextLeaderId,
    );
  }

  @Put(':id/roles/:roleCode')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async assignRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roleCode', new ParseEnumPipe(EDITABLE_USER_ROLE))
    roleCode: EditableRoleCode,
  ): Promise<void> {
    await this.userLogic.setRoleAssignment(id, roleCode, true);
  }

  @Delete(':id/roles/:roleCode')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roleCode', new ParseEnumPipe(EDITABLE_USER_ROLE))
    roleCode: EditableRoleCode,
  ): Promise<void> {
    await this.userLogic.setRoleAssignment(id, roleCode, false);
  }
  @Patch(':id/profile')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateProfile(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() profile: UpdateUserProfileDto,
  ): Promise<void> {
    await this.userLogic.updateProfile(id, profile);
  }

  @Post(':id/profile/sync')
  @UseGuards(SuperAdminGuard)
  @HttpCode(HttpStatus.OK)
  async retryProfileSync(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ profileSyncPending: boolean }> {
    const profileSyncPending = await this.userLogic.retryProfileSync(id);
    return { profileSyncPending };
  }
  @Post('me/sync')
  @HttpCode(HttpStatus.OK)
  async sync(@Req() req: { auth: { userId: string } }): Promise<User> {
    return await this.userLogic.syncFromClerk(req.auth.userId);
  }
}
