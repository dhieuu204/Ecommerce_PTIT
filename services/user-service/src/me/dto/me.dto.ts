import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NOTIFICATION_GROUPS, type NotificationGroup } from '@san/shared';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsNewPassword } from '../../auth/dto/auth.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Số điện thoại Việt Nam: 0 + 9 số */
export const PHONE_PATTERN = /^0\d{9}$/;
export const GENDERS = ['MALE', 'FEMALE', 'OTHER'] as const;

/** Sửa hồ sơ (ACC-04). Chỉ gửi trường muốn đổi; gửi null để xóa SĐT, ngày sinh, giới tính. */
export class UpdateProfileDto {
  @Transform(trim)
  @ValidateIf((_o, v) => v !== undefined)
  @IsString({ message: 'Vui lòng nhập họ tên.' })
  @IsNotEmpty({ message: 'Vui lòng nhập họ tên.' })
  @MaxLength(100, { message: 'Họ tên tối đa 100 ký tự.' })
  fullName?: string;

  /** 0 + 9 số */
  @ApiPropertyOptional({ nullable: true, example: '0912345678' })
  @Transform(trim)
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Matches(PHONE_PATTERN, { message: 'Số điện thoại gồm số 0 và 9 chữ số.' })
  phone?: string | null;

  /** Ngày sinh dạng YYYY-MM-DD */
  @ApiPropertyOptional({ nullable: true, example: '2003-05-20' })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsDateString({ strict: true }, { message: 'Ngày sinh không hợp lệ.' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ngày sinh dạng YYYY-MM-DD.' })
  birthday?: string | null;

  @ApiPropertyOptional({ nullable: true, enum: GENDERS })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsIn(GENDERS, { message: 'Giới tính không hợp lệ.' })
  gender?: (typeof GENDERS)[number] | null;

  /** Ảnh đại diện: đường dẫn trả về từ marketplace POST /uploads/avatar; null = gỡ ảnh (ACC-06) */
  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @IsString({ message: 'Ảnh đại diện không hợp lệ.' })
  @MaxLength(500, { message: 'Ảnh đại diện không hợp lệ.' })
  avatarUrl?: string | null;
}

const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Bắt đầu đổi email (ACC-07): gửi mã tới email đang dùng và email mới */
export class StartEmailChangeDto {
  @Transform(lower)
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254, { message: 'Email tối đa 254 ký tự.' })
  newEmail!: string;

  /** Mật khẩu hiện tại; tài khoản chỉ đăng nhập bằng Google thì bỏ trống */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;
}

/** Nhập hai mã 6 số đã gửi tới email cũ và email mới */
export class ConfirmEmailChangeDto {
  @Matches(/^\d{6}$/, { message: 'Mã gồm 6 chữ số.' })
  oldCode!: string;

  @Matches(/^\d{6}$/, { message: 'Mã gồm 6 chữ số.' })
  newCode!: string;
}

export class ChangePasswordDto {
  /** Mật khẩu hiện tại. Tài khoản chỉ đăng nhập bằng Google (chưa có mật khẩu) thì bỏ trống */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  currentPassword?: string;

  /** Từ 8 đến 72 ký tự */
  @IsNewPassword()
  newPassword!: string;
}

/** Nhóm email người dùng tắt (tài liệu 26). Thư bảo mật luôn gửi, không có trong danh sách */
export class NotificationSettingsDto {
  /** Các nhóm không muốn nhận email: BUYER (đơn mua), SELLER (bán hàng), AFFILIATE (cộng tác viên), ADMIN (quản trị) */
  @ApiProperty({ enum: NOTIFICATION_GROUPS, isArray: true, example: ['AFFILIATE'] })
  @IsArray({ message: 'Danh sách nhóm email không hợp lệ.' })
  @ArrayMaxSize(NOTIFICATION_GROUPS.length)
  @IsIn(NOTIFICATION_GROUPS, { each: true, message: 'Nhóm email không hợp lệ.' })
  mutedEmailGroups!: NotificationGroup[];
}
