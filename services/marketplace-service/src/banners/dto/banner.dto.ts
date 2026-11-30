import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BannerSlot } from '../../../generated/prisma';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Chỉ đường dẫn trong sàn: một dấu / ở đầu (không phải //trang-khac), không khoảng trắng, không dấu \ */
const INTERNAL_PATH = /^\/(?!\/)[^\s\\]*$/;

/** Thêm banner (ADM-03) */
export class CreateBannerDto {
  /** Chỗ hiện: HERO (banner trượt), SIDE (2 ô nhỏ), LAPTOP (ảnh ô quảng cáo laptop) */
  @IsIn(Object.values(BannerSlot), { message: 'Vị trí banner không hợp lệ.' })
  slot!: BannerSlot;

  /** Đường dẫn trả về từ POST /uploads/banner-image */
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng tải ảnh banner.' })
  @MaxLength(500, { message: 'Đường dẫn ảnh quá dài.' })
  imageUrl!: string;

  /** Mô tả ảnh cho trình đọc màn hình */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mô tả ảnh.' })
  @MaxLength(150, { message: 'Mô tả ảnh tối đa 150 ký tự.' })
  alt!: string;

  /** Trang mở khi bấm, chỉ trong sàn, ví dụ /danh-muc/laptop */
  @Transform(trim)
  @IsString()
  @Matches(INTERNAL_PATH, {
    message: 'Đường dẫn phải là trang trong sàn, bắt đầu bằng một dấu /, ví dụ /danh-muc/laptop.',
  })
  @MaxLength(300, { message: 'Đường dẫn tối đa 300 ký tự.' })
  link!: string;

  /** Thứ tự trong cùng vị trí: số nhỏ đứng trước */
  @IsOptional()
  @IsInt({ message: 'Thứ tự phải là số nguyên.' })
  @Min(0, { message: 'Thứ tự nhỏ nhất là 0.' })
  @Max(9999, { message: 'Thứ tự lớn nhất là 9999.' })
  sort?: number;

  @IsOptional()
  @IsBoolean({ message: 'Trạng thái ẩn phải là đúng hoặc sai.' })
  hidden?: boolean;
}

/** Sửa banner: gửi mục muốn đổi */
export class UpdateBannerDto extends PartialType(CreateBannerDto) {}
