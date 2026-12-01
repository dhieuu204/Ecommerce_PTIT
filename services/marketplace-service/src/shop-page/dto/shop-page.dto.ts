import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { trim } from '../../common/content-rules';

/** Thêm nhóm hàng (SHP-08) */
export class CreateGroupDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên nhóm.' })
  @MaxLength(60, { message: 'Tên nhóm tối đa 60 ký tự.' })
  name!: string;

  /** Sản phẩm của shop, theo thứ tự hiện */
  @IsOptional()
  @IsArray({ message: 'Danh sách sản phẩm không hợp lệ.' })
  @ArrayMaxSize(200, { message: 'Mỗi nhóm tối đa 200 sản phẩm.' })
  @ArrayUnique({ message: 'Sản phẩm bị trùng.' })
  @IsUUID('all', { each: true, message: 'Sản phẩm không hợp lệ.' })
  productIds?: string[];

  @IsOptional()
  @IsBoolean({ message: 'hidden phải là true hoặc false.' })
  hidden?: boolean;
}

/** Sửa nhóm hàng: gửi mục muốn đổi; `productIds` thay cả danh sách */
export class UpdateGroupDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên nhóm.' })
  @MaxLength(60, { message: 'Tên nhóm tối đa 60 ký tự.' })
  name?: string;

  @IsOptional()
  @IsArray({ message: 'Danh sách sản phẩm không hợp lệ.' })
  @ArrayMaxSize(200, { message: 'Mỗi nhóm tối đa 200 sản phẩm.' })
  @ArrayUnique({ message: 'Sản phẩm bị trùng.' })
  @IsUUID('all', { each: true, message: 'Sản phẩm không hợp lệ.' })
  productIds?: string[];

  @IsOptional()
  @IsBoolean({ message: 'hidden phải là true hoặc false.' })
  hidden?: boolean;
}

/** Xếp lại thứ tự nhóm: đủ mã mọi nhóm */
export class ReorderGroupsDto {
  @IsArray({ message: 'Thứ tự nhóm không hợp lệ.' })
  @ArrayMaxSize(100)
  @ArrayUnique({ message: 'Nhóm bị trùng.' })
  @IsUUID('all', { each: true, message: 'Nhóm không hợp lệ.' })
  ids!: string[];
}
