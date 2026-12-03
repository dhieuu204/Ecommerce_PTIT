import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { SAFE_LINK, SAFE_LINK_MESSAGE, trim, trimOrNull } from '../../common/content-rules';

/** Tên sàn và logo (ADM-06) */
export class BrandDto {
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Tên sàn từ 2 đến 30 ký tự.' })
  @MaxLength(30, { message: 'Tên sàn từ 2 đến 30 ký tự.' })
  // Tên nằm trong tiêu đề email: không nhận ký tự có thể chen vào phần địa chỉ
  @Matches(/^[^<>"\r\n]+$/, { message: 'Tên sàn không được có ký tự < > ".' })
  name!: string;

  /** Đường dẫn trả về từ POST /uploads/banner-image; trống = logo vẽ sẵn */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  logoUrl?: string | null;
}

class SocialDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên mạng xã hội.' })
  @MaxLength(30, { message: 'Tên tối đa 30 ký tự.' })
  label!: string;

  @Transform(trim)
  @Matches(/^https:\/\/[^\s\\]+$/, { message: 'Link phải bắt đầu bằng https://.' })
  @MaxLength(300)
  url!: string;
}

/** Liên hệ của sàn (ADM-06): mục nào trống thì web không hiện */
export class ContactDto {
  @IsOptional()
  @Transform(trimOrNull)
  @Matches(/^[0-9+().\s-]{6,20}$/, { message: 'Hotline chỉ gồm số, dấu cách, dấu +.' })
  hotline?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(200, { message: 'Địa chỉ tối đa 200 ký tự.' })
  address?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(100, { message: 'Giờ làm việc tối đa 100 ký tự.' })
  hours?: string | null;

  @IsArray({ message: 'Danh sách mạng xã hội không hợp lệ.' })
  @ArrayMaxSize(6, { message: 'Tối đa 6 mạng xã hội.' })
  @ValidateNested({ each: true })
  @Type(() => SocialDto)
  socials!: SocialDto[];
}

class FooterItemDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập chữ của link.' })
  @MaxLength(60, { message: 'Chữ của link tối đa 60 ký tự.' })
  label!: string;

  @Transform(trim)
  @Matches(SAFE_LINK, { message: SAFE_LINK_MESSAGE })
  @MaxLength(300)
  link!: string;
}

class FooterColumnDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên cột.' })
  @MaxLength(40, { message: 'Tên cột tối đa 40 ký tự.' })
  title!: string;

  @IsArray({ message: 'Danh sách link không hợp lệ.' })
  @ArrayMaxSize(10, { message: 'Mỗi cột tối đa 10 link.' })
  @ValidateNested({ each: true })
  @Type(() => FooterItemDto)
  items!: FooterItemDto[];
}

/** Các cột chân trang (ADM-06) */
export class FooterDto {
  @IsArray({ message: 'Danh sách cột không hợp lệ.' })
  @ArrayMaxSize(5, { message: 'Tối đa 5 cột.' })
  @ValidateNested({ each: true })
  @Type(() => FooterColumnDto)
  columns!: FooterColumnDto[];
}

/** Màu chủ đạo (ADM-06): web tự tính các sắc đậm nhạt */
export class ThemeDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @Matches(/^#[0-9a-f]{6}$/, { message: 'Màu có dạng #rrggbb, ví dụ #ee4d2d.' })
  primary!: string;
}

/** Tên trợ lý AI và câu hỏi gợi ý (HC-01, HC-02) */
export class AssistantDto {
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Tên trợ lý từ 2 đến 30 ký tự.' })
  @MaxLength(30, { message: 'Tên trợ lý từ 2 đến 30 ký tự.' })
  @Matches(/^[^<>"\r\n]+$/, { message: 'Tên trợ lý không được có ký tự < > ".' })
  name!: string;

  /** Câu gợi ý khi mở trợ lý; trống thì không hiện câu nào */
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value,
  )
  @IsArray({ message: 'Danh sách câu gợi ý không hợp lệ.' })
  @ArrayMaxSize(6, { message: 'Tối đa 6 câu gợi ý.' })
  @ArrayUnique({ message: 'Câu gợi ý bị trùng.' })
  @IsString({ each: true })
  @MinLength(5, { each: true, message: 'Mỗi câu gợi ý từ 5 đến 80 ký tự.' })
  @MaxLength(80, { each: true, message: 'Mỗi câu gợi ý từ 5 đến 80 ký tự.' })
  samples!: string[];

  /** Câu gợi ý khi đang xem một sản phẩm ("máy này") */
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value,
  )
  @IsArray({ message: 'Danh sách câu gợi ý không hợp lệ.' })
  @ArrayMaxSize(6, { message: 'Tối đa 6 câu gợi ý.' })
  @ArrayUnique({ message: 'Câu gợi ý bị trùng.' })
  @IsString({ each: true })
  @MinLength(5, { each: true, message: 'Mỗi câu gợi ý từ 5 đến 80 ký tự.' })
  @MaxLength(80, { each: true, message: 'Mỗi câu gợi ý từ 5 đến 80 ký tự.' })
  productSamples!: string[];
}
