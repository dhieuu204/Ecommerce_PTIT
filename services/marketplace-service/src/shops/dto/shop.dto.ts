import { MAX_DB_INT } from '@san/nest-common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { trimOrNull } from '../../common/content-rules';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PickupAddressDto {
  /** Mã tỉnh/thành (GET /locations/provinces) */
  @Type(() => Number)
  @IsInt({ message: 'Vui lòng chọn tỉnh/thành.' })
  @Min(1, { message: 'Vui lòng chọn tỉnh/thành.' })
  @Max(MAX_DB_INT, { message: 'Vui lòng chọn tỉnh/thành.' })
  provinceId!: number;

  @Type(() => Number)
  @IsInt({ message: 'Vui lòng chọn quận/huyện.' })
  @Min(1, { message: 'Vui lòng chọn quận/huyện.' })
  @Max(MAX_DB_INT, { message: 'Vui lòng chọn quận/huyện.' })
  districtId!: number;

  @Transform(trim)
  @IsString({ message: 'Vui lòng chọn phường/xã.' })
  @IsNotEmpty({ message: 'Vui lòng chọn phường/xã.' })
  @MaxLength(20)
  wardCode!: string;

  /** Số nhà, tên đường */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập số nhà, tên đường.' })
  @MaxLength(200, { message: 'Địa chỉ tối đa 200 ký tự.' })
  street!: string;
}

export class BankAccountDto {
  /** Tên ngân hàng (web chọn từ danh sách cố định) */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng chọn ngân hàng.' })
  @MaxLength(100)
  bankName!: string;

  /** Số tài khoản: 6 đến 20 chữ số */
  @Transform(trim)
  @Matches(/^\d{6,20}$/, { message: 'Số tài khoản gồm 6 đến 20 chữ số.' })
  accountNumber!: string;

  /** Tên chủ tài khoản (viết hoa, như trên thẻ) */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên chủ tài khoản.' })
  @MaxLength(100, { message: 'Tên chủ tài khoản tối đa 100 ký tự.' })
  accountName!: string;
}

function ShopName(): PropertyDecorator {
  return (target, key) => {
    Transform(trim)(target, key);
    IsString()(target, key);
    Length(3, 80, { message: 'Tên shop từ 3 đến 80 ký tự.' })(target, key);
  };
}
function Phone(): PropertyDecorator {
  return (target, key) => {
    Transform(trim)(target, key);
    Matches(/^0\d{9}$/, { message: 'Số điện thoại gồm số 0 và 9 chữ số.' })(target, key);
  };
}
function Description(): PropertyDecorator {
  return (target, key) => {
    Transform(trim)(target, key);
    IsString()(target, key);
    IsNotEmpty({ message: 'Vui lòng nhập mô tả shop.' })(target, key);
    MaxLength(3000, { message: 'Mô tả tối đa 3000 ký tự.' })(target, key);
  };
}
function LogoUrl(): PropertyDecorator {
  return (target, key) => {
    IsUrl({ require_tld: false }, { message: 'Vui lòng tải logo shop.' })(target, key);
    MaxLength(255)(target, key);
  };
}

/** Hồ sơ mở shop (SHP-01). Bị từ chối thì sửa và nộp lại bằng chính API này. */
export class ShopApplicationDto {
  /** Tên shop, không trùng với shop khác */
  @ShopName()
  name!: string;

  @Description()
  description!: string;

  /** Đường dẫn trả về từ POST /uploads/shop-logo */
  @LogoUrl()
  logoUrl!: string;

  /** Số điện thoại shop: 0 + 9 số */
  @Phone()
  phone!: string;

  @ValidateNested()
  @Type(() => PickupAddressDto)
  pickupAddress!: PickupAddressDto;

  @ValidateNested()
  @Type(() => BankAccountDto)
  bankAccount!: BankAccountDto;
}

/** Sửa thông tin dùng ngay, không cần duyệt (SHP-03). Gửi mục muốn đổi. */
export class UpdateShopDto {
  @IsOptional()
  @Description()
  description?: string;

  @IsOptional()
  @LogoUrl()
  logoUrl?: string;

  @IsOptional()
  @Phone()
  phone?: string;

  /** Ảnh bìa gian hàng: đường dẫn trả về từ POST /uploads/shop-cover; `null` để gỡ ảnh bìa (SHP-07) */
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({ require_tld: false }, { message: 'Ảnh bìa chưa hợp lệ.' })
  @MaxLength(255)
  coverUrl?: string | null;

  @ApiPropertyOptional({ type: PickupAddressDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PickupAddressDto)
  pickupAddress?: PickupAddressDto;

  /** Nhận thanh toán khi nhận hàng (COD-01) */
  @IsOptional()
  @IsBoolean({ message: 'Lựa chọn COD không hợp lệ.' })
  codEnabled?: boolean;

  /** Tạm nghỉ bán (SHP-09): hàng vẫn xem được nhưng không đặt được */
  @IsOptional()
  @IsBoolean({ message: 'Lựa chọn tạm nghỉ không hợp lệ.' })
  onVacation?: boolean;

  /** Lời nhắn cho người mua khi tạm nghỉ; `null` = bỏ */
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(300, { message: 'Lời nhắn tối đa 300 ký tự.' })
  vacationNote?: string | null;

  /** Lúc tự bán lại; `null` = nghỉ tới khi tắt */
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Ngày mở lại không hợp lệ.' })
  vacationUntil?: string | null;

  /** Miễn phí ship cho đơn từ mức này (đồng, tiền hàng sau voucher shop), shop chịu (SHP-10); `null` = tắt */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt({ message: 'Đơn tối thiểu phải là số nguyên (đồng).' })
  @Min(0, { message: 'Đơn tối thiểu không được âm.' })
  @Max(1_000_000_000, { message: 'Đơn tối thiểu quá lớn.' })
  freeShipMinOrder?: number | null;

  /** Shop chịu tối đa mỗi đơn (đồng); `null` = miễn hết phí ship */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt({ message: 'Mức tối đa phải là số nguyên (đồng).' })
  @Min(1000, { message: 'Mức tối đa ít nhất 1.000đ.' })
  @Max(10_000_000, { message: 'Mức tối đa quá lớn.' })
  freeShipMax?: number | null;

  /** Báo khi một phân loại còn bán được xuống tới mức này (tài liệu 26); `null` = tắt */
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt({ message: 'Ngưỡng phải là số nguyên.' })
  @Min(1, { message: 'Ngưỡng ít nhất là 1.' })
  @Max(100_000, { message: 'Ngưỡng tối đa 100.000.' })
  lowStockThreshold?: number | null;
}

/** Đổi tên shop và/hoặc tài khoản ngân hàng: phải duyệt lại (SHP-03). Gửi ít nhất một mục. */
export class ChangeRequestDto {
  @ApiPropertyOptional()
  @IsOptional()
  @ShopName()
  name?: string;

  @ApiPropertyOptional({ type: BankAccountDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => BankAccountDto)
  bankAccount?: BankAccountDto;
}
