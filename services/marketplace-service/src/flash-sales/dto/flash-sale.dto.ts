import { MAX_DB_INT, PageQuery } from '@san/nest-common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { trim } from '../../common/content-rules';

/** Chọn một khung Flash Sale theo giờ bắt đầu (ISO 8601) */
export class FlashSlotQuery {
  /** Giờ bắt đầu khung; bỏ trống = khung đang chạy */
  @IsOptional()
  @IsISO8601({}, { message: 'Giờ bắt đầu khung không hợp lệ.' })
  startAt?: string;
}

/** Sản phẩm của một khung Flash Sale (trang chủ) */
export class FlashSaleListQuery extends PageQuery {
  /** Giờ bắt đầu khung; bỏ trống = khung đang chạy */
  @IsOptional()
  @IsISO8601({}, { message: 'Giờ bắt đầu khung không hợp lệ.' })
  startAt?: string;
}

/** Một phân loại đăng ký Flash Sale */
export class FlashSaleVariantDto {
  @IsUUID('all', { message: 'Phân loại không hợp lệ.' })
  variantId!: string;

  /** Giá Flash (đồng) */
  @Type(() => Number)
  @IsInt({ message: 'Giá Flash phải là số nguyên (đồng).' })
  @Min(1, { message: 'Vui lòng nhập giá Flash.' })
  @Max(MAX_DB_INT, { message: 'Giá Flash quá lớn.' })
  flashPrice!: number;

  /** Số suất bán giá Flash */
  @Type(() => Number)
  @IsInt({ message: 'Số suất phải là số nguyên.' })
  @Min(1, { message: 'Số suất ít nhất là 1.' })
  @Max(100_000, { message: 'Số suất tối đa 100.000.' })
  quantity!: number;
}

/**
 * Đăng ký hoặc sửa một sản phẩm trong một khung Flash Sale (FLS-01). Gửi đủ các phân loại muốn bán giá
 * Flash; phân loại đã đăng ký mà không gửi lên thì được bỏ đăng ký.
 */
export class RegisterFlashSaleDto {
  /** Giờ bắt đầu khung (lấy từ GET /shops/me/flash-sales/slots) */
  @IsISO8601({}, { message: 'Vui lòng chọn khung giờ.' })
  startAt!: string;

  @IsUUID('all', { message: 'Sản phẩm không hợp lệ.' })
  productId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Chọn ít nhất một phân loại.' })
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => FlashSaleVariantDto)
  variants!: FlashSaleVariantDto[];
}

/** Admin đặt khung giờ (FLS-04) */
export class SetFlashHoursDto {
  /** Giờ bắt đầu các khung trong ngày (0–23, giờ Việt Nam) */
  @IsArray({ message: 'Danh sách giờ không hợp lệ.' })
  @ArrayMinSize(1, { message: 'Cần ít nhất 1 khung giờ.' })
  @ArrayMaxSize(24)
  @IsInt({ each: true, message: 'Giờ phải là số nguyên từ 0 đến 23.' })
  @Min(0, { each: true, message: 'Giờ phải từ 0 đến 23.' })
  @Max(23, { each: true, message: 'Giờ phải từ 0 đến 23.' })
  hours!: number[];

  /** Áp dụng từ ngày này, YYYY-MM-DD (giờ Việt Nam), sớm nhất ngày mai */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ngày phải có dạng YYYY-MM-DD.' })
  from!: string;

  /** true: đã biết sẽ gỡ hàng shop đăng ký ở khung bị bỏ */
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

/** Bỏ lần đổi khung giờ đang chờ */
export class CancelFlashHoursQuery {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  force?: boolean;
}

/** Admin gỡ hoặc trả lại một sản phẩm trong khung (FLS-05) */
export class ModerateFlashItemDto {
  @IsISO8601({}, { message: 'Vui lòng chọn khung giờ.' })
  startAt!: string;

  @IsUUID('all', { message: 'Sản phẩm không hợp lệ.' })
  productId!: string;

  /** Lý do (shop đọc), bắt buộc, tối đa 500 ký tự */
  @Transform(trim)
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự.' })
  @IsString({ message: 'Lý do phải là chữ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do.' })
  reason!: string;
}
