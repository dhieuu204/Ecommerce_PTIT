import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQuery } from '@san/nest-common';
import { trim, trimOrNull } from '../../common/content-rules';

const NAME_MESSAGE = 'Tên thương hiệu từ 2 đến 40 ký tự.';

/** Thêm thương hiệu (CAT-05) */
export class CreateBrandDto {
  @Transform(trim)
  @IsString()
  @Length(2, 40, { message: NAME_MESSAGE })
  name!: string;

  /** Từ khóa khách hay gõ cho hãng này, ví dụ Apple: iphone, ipad. Tên hãng tự được tính */
  @IsOptional()
  @IsArray({ message: 'Từ khóa không hợp lệ.' })
  @ArrayMaxSize(20, { message: 'Tối đa 20 từ khóa.' })
  @IsString({ each: true })
  @MaxLength(30, { each: true, message: 'Mỗi từ khóa tối đa 30 ký tự.' })
  keywords?: string[];

  /** Đường dẫn trả về từ POST /uploads/catalog-image */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  logoUrl?: string | null;

  /** Ưu tiên khi tên có nhiều hãng: số nhỏ xét trước */
  @IsOptional()
  @IsInt({ message: 'Thứ tự phải là số nguyên.' })
  @Min(0, { message: 'Thứ tự nhỏ nhất là 0.' })
  @Max(9999, { message: 'Thứ tự lớn nhất là 9999.' })
  sort?: number;
}

/** Sửa thương hiệu: gửi mục muốn đổi. Duyệt và từ chối đề xuất dùng API riêng */
export class UpdateBrandDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 40, { message: NAME_MESSAGE })
  name?: string;

  @IsOptional()
  @IsArray({ message: 'Từ khóa không hợp lệ.' })
  @ArrayMaxSize(20, { message: 'Tối đa 20 từ khóa.' })
  @IsString({ each: true })
  @MaxLength(30, { each: true, message: 'Mỗi từ khóa tối đa 30 ký tự.' })
  keywords?: string[];

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  logoUrl?: string | null;

  @IsOptional()
  @IsInt({ message: 'Thứ tự phải là số nguyên.' })
  @Min(0, { message: 'Thứ tự nhỏ nhất là 0.' })
  @Max(9999, { message: 'Thứ tự lớn nhất là 9999.' })
  sort?: number;

  /** ACTIVE = đang dùng, HIDDEN = ẩn (hàng đang gắn vẫn bán, không hiện hãng) */
  @IsOptional()
  @IsIn(['ACTIVE', 'HIDDEN'], { message: 'Trạng thái phải là ACTIVE hoặc HIDDEN.' })
  status?: 'ACTIVE' | 'HIDDEN';
}

/** Duyệt hoặc từ chối đề xuất */
export class DecideBrandDto {
  @IsIn(['APPROVE', 'REJECT'], { message: 'Quyết định phải là APPROVE hoặc REJECT.' })
  decision!: 'APPROVE' | 'REJECT';

  /** Bắt buộc khi từ chối */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự.' })
  reason?: string | null;
}

/** Shop đề xuất thương hiệu */
export class ProposeBrandDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: NAME_MESSAGE })
  @Length(2, 40, { message: NAME_MESSAGE })
  @Matches(/[\p{L}\p{N}]/u, { message: 'Tên thương hiệu phải có chữ hoặc số.' })
  name!: string;
}

/** Danh sách thương hiệu ở trang admin */
export class AdminBrandQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'PENDING', 'HIDDEN'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'PENDING', 'HIDDEN'], { message: 'Trạng thái không hợp lệ.' })
  status?: 'ACTIVE' | 'PENDING' | 'HIDDEN';

  /** Tìm theo tên */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  q?: string;
}
