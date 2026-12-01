import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { INTERNAL_PATH, INTERNAL_PATH_MESSAGE, trim, trimOrNull } from '../../common/content-rules';

export const AUDIENCES = ['ALL', 'BUYERS', 'SELLERS', 'AFFILIATES'] as const;
export type Audience = (typeof AUDIENCES)[number];

export class AudienceQuery {
  @ApiProperty({ enum: AUDIENCES })
  @IsIn(AUDIENCES, { message: 'Nhóm nhận không hợp lệ.' })
  audience!: Audience;
}

/** Soạn thông báo gửi nhóm (MSG-03) */
export class CreateAnnouncementDto extends AudienceQuery {
  @Transform(trim)
  @IsString({ message: 'Tiêu đề phải là chữ.' })
  @Length(5, 150, { message: 'Tiêu đề dài từ 5 đến 150 ký tự.' })
  title!: string;

  @Transform(trim)
  @IsString({ message: 'Nội dung phải là chữ.' })
  @Length(10, 500, { message: 'Nội dung dài từ 10 đến 500 ký tự.' })
  content!: string;

  /** Trang trong sàn mở khi bấm thông báo, ví dụ /gian-hang; trống = không mở trang nào */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(255, { message: 'Đường dẫn tối đa 255 ký tự.' })
  @Matches(INTERNAL_PATH, { message: INTERNAL_PATH_MESSAGE })
  link?: string | null;
}
