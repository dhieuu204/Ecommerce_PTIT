import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PageQuery } from '@san/nest-common';
import { PERMISSIONS, type Permission } from '@san/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsEmail,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const STATUSES = ['UNVERIFIED', 'ACTIVE', 'LOCKED'] as const;
/** STAFF = tài khoản quản trị (có bộ quyền), CUSTOMER = tài khoản khách (tài liệu 28) */
const KINDS = ['STAFF', 'CUSTOMER'] as const;

export class ListUsersQuery extends PageQuery {
  /** Tìm theo email hoặc họ tên (không phân biệt hoa thường) */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES, { message: 'Trạng thái không hợp lệ.' })
  status?: (typeof STATUSES)[number];

  /** Chỉ người có bộ quyền này */
  @ApiPropertyOptional({ enum: PERMISSIONS })
  @IsOptional()
  @IsIn(PERMISSIONS, { message: 'Bộ quyền không hợp lệ.' })
  permission?: Permission;

  /** Chỉ tài khoản quản trị hoặc chỉ tài khoản khách */
  @ApiPropertyOptional({ enum: KINDS })
  @IsOptional()
  @IsIn(KINDS, { message: 'Loại tài khoản không hợp lệ.' })
  kind?: (typeof KINDS)[number];
}

/** Lấy mã tài khoản theo từng đợt (marketplace gửi thông báo cho mọi người dùng, MSG-03) */
export class UserIdsQuery {
  /** Mã cuối của đợt trước; bỏ trống = đợt đầu */
  @IsOptional()
  @IsUUID('all', { message: 'Mã không hợp lệ.' })
  after?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limit?: number;
}

class ReasonDto {
  /** Lý do (ghi vào nhật ký thao tác) */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do.' })
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự.' })
  reason!: string;
}

export class SetPermissionsDto extends ReasonDto {
  /** Danh sách đầy đủ bộ quyền sau khi đổi; nhân viên luôn có ít nhất một (thôi việc thì khóa tài khoản) */
  @ApiProperty({ enum: PERMISSIONS, isArray: true })
  @IsArray()
  @ArrayNotEmpty({
    message: 'Nhân viên cần ít nhất một bộ quyền. Muốn thôi cho truy cập thì khóa tài khoản.',
  })
  @ArrayUnique()
  @IsIn(PERMISSIONS, { each: true, message: 'Bộ quyền không hợp lệ.' })
  permissions!: Permission[];
}

export class LockUserDto extends ReasonDto {}

/** Tạo tài khoản nhân viên quản trị (tài liệu 28) */
export class CreateStaffDto extends SetPermissionsDto {
  /** Email riêng của nhân viên, chưa có tài khoản nào dùng */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(254, { message: 'Email quá dài.' })
  email!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập họ tên.' })
  @MaxLength(100, { message: 'Họ tên tối đa 100 ký tự.' })
  fullName!: string;
}
