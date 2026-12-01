import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { SectionType } from '../../../generated/prisma';
import { trimOrNull } from '../../common/content-rules';

/** Thêm khối trang chủ (ADM-04) */
export class CreateSectionDto {
  @IsIn(Object.values(SectionType), { message: 'Loại khối không hợp lệ.' })
  type!: SectionType;

  /** Tiêu đề khối; để trống thì không hiện tiêu đề */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(100, { message: 'Tiêu đề tối đa 100 ký tự.' })
  title?: string | null;

  /** Cấu hình theo loại khối (src/sections/section-config.ts) */
  @IsOptional()
  @IsObject({ message: 'Cấu hình khối không hợp lệ.' })
  config?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean({ message: 'Trạng thái ẩn phải là đúng hoặc sai.' })
  hidden?: boolean;
}

/** Sửa khối: gửi mục muốn đổi, không đổi loại khối. `config` gửi là thay cả cấu hình */
export class UpdateSectionDto {
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(100, { message: 'Tiêu đề tối đa 100 ký tự.' })
  title?: string | null;

  @IsOptional()
  @IsObject({ message: 'Cấu hình khối không hợp lệ.' })
  config?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean({ message: 'Trạng thái ẩn phải là đúng hoặc sai.' })
  hidden?: boolean;
}

/** Xếp lại thứ tự: đủ mã mọi khối */
export class ReorderSectionsDto {
  @IsArray({ message: 'Thứ tự khối không hợp lệ.' })
  @ArrayMaxSize(100)
  @ArrayUnique({ message: 'Khối bị trùng.' })
  @IsUUID('all', { each: true, message: 'Khối không hợp lệ.' })
  ids!: string[];
}
