import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQuery } from '@san/nest-common';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/** Admin chỉ xem shop đã được duyệt: đang hoạt động hoặc bị đình chỉ */
export const ADMIN_SHOP_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;

const trimToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

/** Admin gắn hoặc gỡ nhãn "Chính hãng" (SHP-05) */
export class SetShopOfficialDto {
  /** true: gắn nhãn, false: gỡ nhãn */
  @IsBoolean({ message: 'Giá trị nhãn không hợp lệ.' })
  official!: boolean;

  /** Lý do, ghi vào nhật ký admin */
  @Transform(trimToUndefined)
  @IsString({ message: 'Vui lòng nhập lý do.' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do.' })
  @MinLength(5, { message: 'Lý do dài từ 5 đến 500 ký tự.' })
  @MaxLength(500, { message: 'Lý do dài từ 5 đến 500 ký tự.' })
  reason!: string;
}

export class ListAdminShopsQuery extends PageQuery {
  /** true: chỉ shop có nhãn "Chính hãng" */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'Giá trị lọc nhãn không hợp lệ.' })
  official?: boolean;

  /** ACTIVE: đang hoạt động, SUSPENDED: bị đình chỉ. Không gửi = cả hai */
  @ApiPropertyOptional({ enum: ADMIN_SHOP_STATUSES })
  @IsOptional()
  @IsIn(ADMIN_SHOP_STATUSES, { message: 'Trạng thái không hợp lệ.' })
  status?: (typeof ADMIN_SHOP_STATUSES)[number];

  /** Tìm theo tên shop (không phân biệt hoa thường) */
  @ApiPropertyOptional({ example: 'hoa mai' })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'Từ khóa tối đa 100 ký tự.' })
  q?: string;
}
