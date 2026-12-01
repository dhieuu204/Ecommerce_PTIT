import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQuery } from '@san/nest-common';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trim } from '../../common/content-rules';

export const PRODUCT_STATUSES = ['ACTIVE', 'HIDDEN', 'REMOVED'] as const;

const toBool = ({ value }: { value: unknown }) =>
  value === 'true' || value === true ? true : value === 'false' || value === false ? false : value;

export class AdminProductsQuery extends PageQuery {
  /** Tên sản phẩm hoặc tên shop, gõ có dấu hay không dấu đều được */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100, { message: 'Từ khóa tối đa 100 ký tự.' })
  q?: string;

  @ApiPropertyOptional({ enum: PRODUCT_STATUSES })
  @IsOptional()
  @IsIn(PRODUCT_STATUSES, { message: 'Trạng thái không hợp lệ.' })
  status?: (typeof PRODUCT_STATUSES)[number];

  @IsOptional()
  @IsUUID('all', { message: 'Shop không hợp lệ.' })
  shopId?: string;

  /** Danh mục cấp 1 hoặc cấp 2 */
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục không hợp lệ.' })
  categoryId?: string;
}

export class AdminReviewsQuery extends PageQuery {
  /** Nội dung đánh giá, tên người viết, tên sản phẩm hoặc tên shop */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100, { message: 'Từ khóa tối đa 100 ký tự.' })
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  /** true: đã gỡ; false: đang hiện; bỏ trống = tất cả */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean({ message: 'removed phải là true hoặc false.' })
  removed?: boolean;

  @IsOptional()
  @Transform(toBool)
  @IsBoolean({ message: 'withImages phải là true hoặc false.' })
  withImages?: boolean;

  @IsOptional()
  @IsUUID('all', { message: 'Sản phẩm không hợp lệ.' })
  productId?: string;

  @IsOptional()
  @IsUUID('all', { message: 'Shop không hợp lệ.' })
  shopId?: string;
}
