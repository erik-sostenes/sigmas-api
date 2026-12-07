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
} from '@nestjs/common';
import { UserLogicI } from '../../business/user.ports';
import { User } from '../../business/user.model';
import { ClerkAuthGuard } from './guards/clerk-auth.guard';
import { SuperAdminGuard } from './guards/super-admin.guard';
import { UserExceptionFilter } from './user-exception.filter';
import { UpdateUserProfileDto, TransferUserRoleDto } from './user.dto';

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
