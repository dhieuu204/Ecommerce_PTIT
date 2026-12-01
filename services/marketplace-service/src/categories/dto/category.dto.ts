import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SPEC_KEY, SPEC_LABEL_MAX } from '../../catalog/specs';
import { trim, trimOrNull } from '../../common/content-rules';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SLUG_MESSAGE = 'Slug chỉ gồm chữ thường không dấu, số và dấu gạch nối, ví dụ dien-thoai.';

/** Một ô trong mẫu thông số (CAT-06) */
export class SpecFieldDto {
  /** Mã ô đang có; trống = ô mới, hệ thống đặt mã theo tên. Gửi lại đúng mã để giữ dữ liệu sản phẩm đã nhập */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @Matches(SPEC_KEY, { message: 'Mã thông số không hợp lệ.' })
  key?: string | null;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên thông số.' })
  @MaxLength(SPEC_LABEL_MAX, { message: `Tên thông số tối đa ${SPEC_LABEL_MAX} ký tự.` })
  label!: string;

  /** Danh sách giá trị để seller chọn; trống = gõ tự do */
  @IsOptional()
  @IsArray({ message: 'Danh sách giá trị không hợp lệ.' })
  @ArrayMaxSize(60, { message: 'Mỗi thông số tối đa 60 giá trị.' })
  @IsString({ each: true })
  @MaxLength(80, { each: true, message: 'Mỗi giá trị tối đa 80 ký tự.' })
  options?: string[];

  /** Cho người mua lọc theo thông số này */
  @IsOptional()
  @IsBoolean({ message: 'filterable phải là true hoặc false.' })
  filterable?: boolean;
}

/** Một mức giá lọc nhanh (CAT-06): có ít nhất một đầu */
export class PriceRangeDto {
  @IsOptional()
  @IsInt({ message: 'Giá phải là số nguyên (đồng).' })
  @Min(0, { message: 'Giá không được âm.' })
  @Max(2_000_000_000, { message: 'Giá quá lớn.' })
  min?: number | null;

  @IsOptional()
  @IsInt({ message: 'Giá phải là số nguyên (đồng).' })
  @Min(1, { message: 'Giá phải lớn hơn 0.' })
  @Max(2_000_000_000, { message: 'Giá quá lớn.' })
  max?: number | null;
}

/** Thêm danh mục (CAT-01) */
export class CreateCategoryDto {
  /** Tên hiển thị, ví dụ "Điện thoại" */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên danh mục.' })
  @MaxLength(60, { message: 'Tên danh mục tối đa 60 ký tự.' })
  name!: string;

  /** Dùng trên đường dẫn web: chữ thường không dấu, gạch nối, ví dụ dien-thoai. Không trùng */
  @Transform(trim)
  @IsString()
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(80, { message: 'Slug tối đa 80 ký tự.' })
  slug!: string;

  /** Danh mục cha (cấp 1). Trống = tạo danh mục cấp 1 */
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục cha không hợp lệ.' })
  parentId?: string | null;

  /** Tên icon lucide (dùng cho danh mục cấp 1), ví dụ smartphone */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(40, { message: 'Tên icon tối đa 40 ký tự.' })
  icon?: string | null;

  /** Ảnh ô danh mục: đường dẫn trả về từ POST /uploads/catalog-image; null = dùng icon (CAT-06) */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  /** Mẫu thông số; mảng rỗng = theo danh mục cha (CAT-06) */
  @IsOptional()
  @IsArray({ message: 'Mẫu thông số không hợp lệ.' })
  @ArrayMaxSize(30, { message: 'Mẫu thông số tối đa 30 ô.' })
  @ValidateNested({ each: true })
  @Type(() => SpecFieldDto)
  specTemplate?: SpecFieldDto[];

  /** Mức giá lọc nhanh; mảng rỗng = theo danh mục cha (CAT-06) */
  @IsOptional()
  @IsArray({ message: 'Mức giá không hợp lệ.' })
  @ArrayMaxSize(6, { message: 'Tối đa 6 mức giá.' })
  @ValidateNested({ each: true })
  @Type(() => PriceRangeDto)
  priceRanges?: PriceRangeDto[];

  /** Thứ tự: số nhỏ đứng trước */
  @IsOptional()
  @IsInt({ message: 'Thứ tự phải là số nguyên.' })
  @Min(0, { message: 'Thứ tự nhỏ nhất là 0.' })
  @Max(9999, { message: 'Thứ tự lớn nhất là 9999.' })
  sort?: number;
}

/** Sửa danh mục: gửi mục muốn đổi. `parentId: null` = chuyển thành cấp 1 */
export class UpdateCategoryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên danh mục.' })
  @MaxLength(60, { message: 'Tên danh mục tối đa 60 ký tự.' })
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(80, { message: 'Slug tối đa 80 ký tự.' })
  slug?: string;

  /** Danh mục cha mới (cấp 1); null = thành danh mục cấp 1 */
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục cha không hợp lệ.' })
  parentId?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(40, { message: 'Tên icon tối đa 40 ký tự.' })
  icon?: string | null;

  /** Ảnh ô danh mục: đường dẫn trả về từ POST /uploads/catalog-image; null = dùng icon (CAT-06) */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  /** Mẫu thông số; mảng rỗng = theo danh mục cha (CAT-06) */
  @IsOptional()
  @IsArray({ message: 'Mẫu thông số không hợp lệ.' })
  @ArrayMaxSize(30, { message: 'Mẫu thông số tối đa 30 ô.' })
  @ValidateNested({ each: true })
  @Type(() => SpecFieldDto)
  specTemplate?: SpecFieldDto[];

  /** Mức giá lọc nhanh; mảng rỗng = theo danh mục cha (CAT-06) */
  @IsOptional()
  @IsArray({ message: 'Mức giá không hợp lệ.' })
  @ArrayMaxSize(6, { message: 'Tối đa 6 mức giá.' })
  @ValidateNested({ each: true })
  @Type(() => PriceRangeDto)
  priceRanges?: PriceRangeDto[];

  @IsOptional()
  @IsInt({ message: 'Thứ tự phải là số nguyên.' })
  @Min(0, { message: 'Thứ tự nhỏ nhất là 0.' })
  @Max(9999, { message: 'Thứ tự lớn nhất là 9999.' })
  sort?: number;

  /** Ẩn khỏi web; sản phẩm đang gắn vẫn bán bình thường */
  @IsOptional()
  @IsBoolean({ message: 'hidden phải là true hoặc false.' })
  hidden?: boolean;
}
