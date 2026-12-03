import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQuery } from '@san/nest-common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const BUYER_TABS = [
  'ALL',
  'UNPAID',
  'PROCESSING',
  'TO_SHIP',
  'SHIPPING',
  'COMPLETED',
  'CANCELLED',
] as const;
export const ADMIN_TABS = [...BUYER_TABS, 'INCIDENT'] as const;
export type BuyerTab = (typeof ADMIN_TABS)[number];

export const SHOP_ORDER_STATUSES = [
  'PENDING',
  'TO_CONFIRM',
  'CONFIRMED',
  'CANCEL_REQUESTED',
  'CANCELLED',
  'SHIPPING',
  'DELIVERED',
  'COMPLETED',
  'RETURNING',
  'RETURNED',
  'FAILED',
  'INCIDENT',
  'INCIDENT_RESOLVED',
] as const;

export class BuyerOrdersQuery extends PageQuery {
  /** ALL, UNPAID (chưa trả), PROCESSING (chờ duyệt/xác nhận), TO_SHIP (chờ giao), SHIPPING (đang giao), COMPLETED, CANCELLED */
  @ApiPropertyOptional({ enum: BUYER_TABS, default: 'ALL' })
  @IsOptional()
  @IsIn(BUYER_TABS, { message: 'Tab không hợp lệ.' })
  tab: BuyerTab = 'ALL';

  /**
   * Người mua (ORD-08): mã đơn, tên shop hoặc tên sản phẩm (gõ có dấu hay không dấu đều được).
   * Admin: mã đơn tổng hoặc mã đơn con.
   */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100, { message: 'Từ khóa tối đa 100 ký tự.' })
  q?: string;
}

export class AdminOrdersQuery extends BuyerOrdersQuery {
  /** Như người mua, thêm INCIDENT (đơn có sự cố GHN chờ xác nhận) */
  @ApiPropertyOptional({ enum: ADMIN_TABS, default: 'ALL' })
  @IsOptional()
  @IsIn(ADMIN_TABS, { message: 'Tab không hợp lệ.' })
  override tab: BuyerTab = 'ALL';
}

export class ShopOrdersQuery extends PageQuery {
  @ApiPropertyOptional({ enum: SHOP_ORDER_STATUSES })
  @IsOptional()
  @IsIn(SHOP_ORDER_STATUSES, { message: 'Trạng thái không hợp lệ.' })
  status?: (typeof SHOP_ORDER_STATUSES)[number];

  /** Mã đơn, mã vận đơn GHN (phần đầu); tên người mua, người nhận, sản phẩm (không phân biệt dấu) */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100, { message: 'Từ khóa tối đa 100 ký tự.' })
  q?: string;
}

/** Xác nhận nhiều đơn một lần (SHP-12) */
export class BulkConfirmDto {
  @IsArray({ message: 'Danh sách đơn không hợp lệ.' })
  @ArrayMinSize(1, { message: 'Chọn ít nhất 1 đơn.' })
  @ArrayMaxSize(50, { message: 'Mỗi lần xác nhận tối đa 50 đơn.' })
  @ArrayUnique({ message: 'Đơn bị trùng.' })
  @IsUUID('all', { each: true, message: 'Đơn hàng không hợp lệ.' })
  ids!: string[];
}

/** Xuất Excel đơn của shop (SHP-12) */
export class ExportOrdersQuery {
  /** Ngày đầu YYYY-MM-DD (giờ Việt Nam); trống = 30 ngày gần nhất */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  from?: string;

  /** Ngày cuối, gồm cả ngày này */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  to?: string;

  @ApiPropertyOptional({ enum: SHOP_ORDER_STATUSES })
  @IsOptional()
  @IsIn(SHOP_ORDER_STATUSES, { message: 'Trạng thái không hợp lệ.' })
  status?: (typeof SHOP_ORDER_STATUSES)[number];
}

export class ReasonDto {
  /** Lý do (bắt buộc), 3–500 ký tự */
  @Transform(trim)
  @Length(3, 500, { message: 'Lý do dài từ 3 đến 500 ký tự.' })
  @IsString({ message: 'Lý do phải là chữ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do.' })
  reason!: string;
}

export class ReturnReceivedDto {
  /** Các dòng hàng nhập lại kho (dòng không có trong danh sách = hàng hỏng, không nhập) */
  @IsArray({ message: 'Danh sách dòng hàng không hợp lệ.' })
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true, message: 'Dòng hàng không hợp lệ.' })
  restockItemIds!: string[];
}

export class IncidentDto {
  /** Ghi chú xác nhận sự cố (ví dụ GHN xác nhận thất lạc ngày nào), 3–500 ký tự */
  @Transform(trim)
  @Length(3, 500, { message: 'Ghi chú dài từ 3 đến 500 ký tự.' })
  @IsString({ message: 'Ghi chú phải là chữ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập ghi chú.' })
  note!: string;
}
