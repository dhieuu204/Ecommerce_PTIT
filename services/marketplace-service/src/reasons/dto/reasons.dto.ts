import { REASON_KINDS, type ReasonKind } from '@san/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { trim, trimOrNull } from '../../common/content-rules';

export class ReasonItemDto {
  /** Mã của lý do có sẵn; bỏ trống = lý do mới */
  @IsOptional()
  @IsString()
  @MaxLength(30)
  code?: string;

  @Transform(trim)
  @IsString({ message: 'Lý do phải là chữ.' })
  // Từ 5 ký tự: mọi API nhận lý do đều nhận được (gỡ nội dung, đình chỉ cần ít nhất 5 ký tự)
  @Length(5, 100, { message: 'Lý do dài từ 5 đến 100 ký tự.' })
  label!: string;

  /** Dòng giải thích (chỉ nhóm Báo cáo vi phạm) */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(120, { message: 'Giải thích tối đa 120 ký tự.' })
  hint?: string | null;

  /** ITEM = lỗi của hàng, SHOP = lỗi của shop (chỉ nhóm Trả hàng) */
  @IsOptional()
  @IsIn(REASON_KINDS, { message: 'Chọn lỗi của hàng hoặc lỗi của shop.' })
  kind?: ReasonKind;
}

export class SetReasonsDto {
  /** Toàn bộ lý do của nhóm theo thứ tự hiện */
  @IsArray()
  @ArrayMinSize(1, { message: 'Cần ít nhất 1 lý do.' })
  @ArrayMaxSize(20, { message: 'Tối đa 20 lý do.' })
  @ValidateNested({ each: true })
  @Type(() => ReasonItemDto)
  items!: ReasonItemDto[];
}
