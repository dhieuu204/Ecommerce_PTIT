import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppError, CurrentUser, Public, RequirePermissions, type AuthUser } from '@san/nest-common';
import { REASON_GROUPS, REASON_GROUP_KEYS, type ReasonGroup, type ReasonLists } from '@san/shared';
import { SetReasonsDto } from './dto/reasons.dto';
import { ReasonsService, type AdminReasons } from './reasons.service';

/** Danh sách lý do để chọn khi hủy đơn, trả hàng, báo cáo (ADM-07). Không cần đăng nhập */
@ApiTags('Danh sách lý do')
@Public()
@Controller('reasons')
export class ReasonsController {
  constructor(private readonly reasons: ReasonsService) {}

  /** Lý do của người mua và người bán (nhóm của admin xem ở /admin/reasons) */
  @Get()
  async get(): Promise<Partial<ReasonLists>> {
    const lists = await this.reasons.lists();
    return Object.fromEntries(
      REASON_GROUP_KEYS.filter((g) => REASON_GROUPS[g].usedBy !== 'ADMIN').map((g) => [
        g,
        lists[g],
      ]),
    );
  }
}

function groupOrFail(group: string): ReasonGroup {
  if (!REASON_GROUP_KEYS.includes(group as ReasonGroup)) {
    throw new AppError(404, 'NOT_FOUND', 'Không có nhóm lý do này.');
  }
  return group as ReasonGroup;
}

/** Admin xem và sửa danh sách lý do (ADM-07). Xem: mọi admin; sửa: bộ quyền SYSTEM, ghi nhật ký */
@ApiTags('Admin › Danh sách lý do')
@ApiBearerAuth()
@RequirePermissions('SYSTEM', 'MODERATION', 'SUPPORT', 'FINANCE')
@Controller('admin/reasons')
export class AdminReasonsController {
  constructor(private readonly reasons: ReasonsService) {}

  /** Mọi nhóm và nhóm nào đã sửa khác mặc định */
  @Get()
  get(): Promise<AdminReasons> {
    return this.reasons.admin();
  }

  /** Thay toàn bộ lý do của một nhóm (thêm, bớt, sửa chữ, xếp lại). Phiếu đã gửi giữ chữ cũ */
  @Put(':group')
  @RequirePermissions('SYSTEM')
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR: lý do trùng, thiếu loại lỗi' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có nhóm này' })
  set(
    @CurrentUser() admin: AuthUser,
    @Param('group') group: string,
    @Body() dto: SetReasonsDto,
  ): Promise<AdminReasons> {
    return this.reasons.set(admin, groupOrFail(group), dto.items);
  }

  /** Về danh sách mặc định của nhóm */
  @Delete(':group')
  @RequirePermissions('SYSTEM')
  reset(@CurrentUser() admin: AuthUser, @Param('group') group: string): Promise<AdminReasons> {
    return this.reasons.reset(admin, groupOrFail(group));
  }
}
