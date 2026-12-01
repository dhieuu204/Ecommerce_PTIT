import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { trim } from '../../common/content-rules';

/** Thêm trang nội dung (ADM-05) */
export class CreatePageDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tiêu đề trang.' })
  @MaxLength(120, { message: 'Tiêu đề tối đa 120 ký tự.' })
  title!: string;

  /** Dùng trên đường dẫn /trang/<slug> */
  @Transform(trim)
  @IsString()
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: 'Đường dẫn chỉ gồm chữ thường không dấu, số và dấu gạch nối.',
  })
  @MaxLength(80, { message: 'Đường dẫn tối đa 80 ký tự.' })
  slug!: string;

  /** Định dạng đơn giản: # tiêu đề, - danh sách, **đậm**, [chữ](link); {{phi_san}}… là số lấy từ cấu hình */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập nội dung.' })
  @MaxLength(20000, { message: 'Nội dung tối đa 20.000 ký tự.' })
  content!: string;

  @IsOptional()
  @IsBoolean({ message: 'Trạng thái ẩn phải là đúng hoặc sai.' })
  hidden?: boolean;
}

/** Sửa trang: gửi mục muốn đổi */
export class UpdatePageDto extends PartialType(CreatePageDto) {}
