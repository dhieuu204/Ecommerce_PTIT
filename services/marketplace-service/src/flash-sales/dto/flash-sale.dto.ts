import { PageQuery } from '@san/nest-common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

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
