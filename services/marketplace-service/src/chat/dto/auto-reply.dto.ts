import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { trim, trimOrNull } from '../../common/content-rules';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class AwayReplyDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập câu trả lời ngoài giờ.' })
  @MaxLength(500, { message: 'Câu trả lời tối đa 500 ký tự.' })
  text!: string;

  /** Bắt đầu nghỉ, giờ Việt Nam, ví dụ 22:00 */
  @Matches(HHMM, { message: 'Giờ dạng 22:00.' })
  from!: string;

  /** Hết nghỉ, ví dụ 08:00 (qua đêm được) */
  @Matches(HHMM, { message: 'Giờ dạng 08:00.' })
  to!: string;
}

export class FaqDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập câu hỏi.' })
  @MaxLength(120, { message: 'Câu hỏi tối đa 120 ký tự.' })
  question!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập câu trả lời.' })
  @MaxLength(500, { message: 'Câu trả lời tối đa 500 ký tự.' })
  answer!: string;
}

/** Trả lời chat tự động (SHP-11): gửi cả bộ, mục trống là tắt */
export class AutoReplyDto {
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500, { message: 'Lời chào tối đa 500 ký tự.' })
  welcome?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => AwayReplyDto)
  away?: AwayReplyDto | null;

  @IsArray({ message: 'Danh sách câu hỏi không hợp lệ.' })
  @ArrayMaxSize(10, { message: 'Tối đa 10 câu hỏi thường gặp.' })
  @ValidateNested({ each: true })
  @Type(() => FaqDto)
  faqs!: FaqDto[];
}
