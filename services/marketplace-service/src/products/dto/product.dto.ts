import { ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_DB_INT, PageQuery } from '@san/nest-common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import { MAX_SPECS, SPEC_LABEL_MAX, SPEC_VALUE_MAX } from '../../catalog/specs';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Chuỗi rỗng coi như không có (null) */
const trimOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** Một biến thể (SKU) khi tạo/sửa sản phẩm */
export class VariantInputDto {
  /** Chỉ khi sửa (PUT): mã biến thể đang có. Không gửi = biến thể mới */
  @IsOptional()
  @IsUUID('all', { message: 'Mã biến thể không hợp lệ.' })
  id?: string;

  /** Lựa chọn của nhóm 1, ví dụ "Đen". Trống nếu sản phẩm không có nhóm 1 */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(30, { message: 'Tên lựa chọn tối đa 30 ký tự.' })
  option1Value?: string | null;

  /** Lựa chọn của nhóm 2, ví dụ "256GB". Trống nếu sản phẩm không có nhóm 2 */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(30, { message: 'Tên lựa chọn tối đa 30 ký tự.' })
  option2Value?: string | null;

  /** Giá bán (đồng) */
  @IsInt({ message: 'Giá phải là số nguyên (đồng).' })
  @Max(MAX_DB_INT, { message: 'Giá quá lớn.' })
  price!: number;

  /** Giá gốc (đồng), phải lớn hơn giá bán; trống = không giảm giá */
  @IsOptional()
  @IsInt({ message: 'Giá gốc phải là số nguyên (đồng).' })
  @Max(MAX_DB_INT, { message: 'Giá gốc quá lớn.' })
  originalPrice?: number | null;

  /**
   * Tồn kho ban đầu, bắt buộc với biến thể mới. Biến thể đang có (gửi `id`) bỏ qua trường này:
   * đổi tồn bằng API điều chỉnh tồn
   */
  @IsOptional()
  @IsInt({ message: 'Tồn kho phải là số nguyên.' })
  @Min(0, { message: 'Tồn kho không được âm.' })
  @Max(MAX_DB_INT, { message: 'Tồn kho quá lớn.' })
  stock?: number;
}

/** Một ảnh sản phẩm */
export class ImageInputDto {
  /** Đường dẫn trả về từ POST /uploads/product-image */
  @IsString({ message: 'Đường dẫn ảnh không hợp lệ.' })
  @IsNotEmpty({ message: 'Đường dẫn ảnh không hợp lệ.' })
  @MaxLength(255)
  url!: string;

  /** Trống = ảnh chung; có giá trị = ảnh riêng của lựa chọn đó ở nhóm 1 (ví dụ ảnh màu Đen) */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(30)
  option1Value?: string | null;
}

/** Một dòng thông số (CAT-06) */
export class SpecInputDto {
  /** Mã ô trong mẫu của danh mục; trống = dòng tự thêm */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(40)
  key?: string | null;

  @Transform(trim)
  @IsString()
  @MaxLength(SPEC_LABEL_MAX, { message: `Tên thông số tối đa ${SPEC_LABEL_MAX} ký tự.` })
  label!: string;

  /** Trống = bỏ dòng này */
  @Transform(trim)
  @IsString()
  @MaxLength(SPEC_VALUE_MAX, { message: `Giá trị thông số tối đa ${SPEC_VALUE_MAX} ký tự.` })
  value!: string;
}

/** Tạo sản phẩm, hoặc gửi lại toàn bộ khi sửa (CAT-02, CAT-03) */
export class ProductInputDto {
  /** Tên sản phẩm, 5–120 ký tự */
  @Transform(trim)
  @IsString()
  @Length(5, 120, { message: 'Tên sản phẩm từ 5 đến 120 ký tự.' })
  name!: string;

  /** Mô tả, 20–5000 ký tự */
  @Transform(trim)
  @IsString()
  @Length(20, 5000, { message: 'Mô tả từ 20 đến 5000 ký tự.' })
  description!: string;

  /** Danh mục cấp 2, chưa ẩn */
  @IsUUID('all', { message: 'Vui lòng chọn danh mục.' })
  categoryId!: string;

  /** Thương hiệu (GET /shops/me/brands). null = không có thương hiệu; không gửi = giữ nguyên khi sửa (CAT-05) */
  @IsOptional()
  @IsUUID('all', { message: 'Thương hiệu không hợp lệ.' })
  brandId?: string | null;

  /** Thông số: theo mẫu của danh mục (gửi `key`) và dòng tự thêm; không gửi = giữ nguyên khi sửa (CAT-06) */
  @IsOptional()
  @IsArray({ message: 'Thông số không hợp lệ.' })
  @ArrayMaxSize(MAX_SPECS, { message: `Tối đa ${MAX_SPECS} thông số.` })
  @ValidateNested({ each: true })
  @Type(() => SpecInputDto)
  specs?: SpecInputDto[];

  /** Khối lượng khi đóng gói (gram) */
  @IsInt({ message: 'Khối lượng phải là số nguyên (gram).' })
  @Min(1, { message: 'Khối lượng ít nhất 1 g.' })
  @Max(MAX_DB_INT, { message: 'Khối lượng quá lớn.' })
  weight!: number;

  /** Tên nhóm phân loại 1, ví dụ "Màu sắc". Trống = sản phẩm không phân loại */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(30, { message: 'Tên nhóm phân loại tối đa 30 ký tự.' })
  option1Name?: string | null;

  /** Tên nhóm phân loại 2, ví dụ "Dung lượng". Chỉ có khi đã có nhóm 1 */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(30, { message: 'Tên nhóm phân loại tối đa 30 ký tự.' })
  option2Name?: string | null;

  /** Các biến thể. Không có nhóm phân loại thì gửi đúng 1 biến thể không có lựa chọn */
  @IsArray({ message: 'Vui lòng thêm biến thể.' })
  @ArrayMinSize(1, { message: 'Sản phẩm cần ít nhất 1 biến thể.' })
  @ArrayMaxSize(400, { message: 'Quá nhiều biến thể.' })
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants!: VariantInputDto[];

  /** Ảnh chung (ảnh đầu là ảnh bìa) và ảnh theo lựa chọn nhóm 1 */
  @IsArray({ message: 'Vui lòng thêm ảnh sản phẩm.' })
  @ArrayMinSize(1, { message: 'Sản phẩm cần ít nhất 1 ảnh.' })
  @ArrayMaxSize(100, { message: 'Quá nhiều ảnh.' })
  @ValidateNested({ each: true })
  @Type(() => ImageInputDto)
  images!: ImageInputDto[];
}

/** Ẩn/hiện sản phẩm */
export class ProductStatusDto {
  /** ACTIVE = đang bán, HIDDEN = tạm ẩn */
  @IsIn(['ACTIVE', 'HIDDEN'], { message: 'Trạng thái phải là ACTIVE hoặc HIDDEN.' })
  status!: 'ACTIVE' | 'HIDDEN';
}

/** Ghim sản phẩm lên đầu trang shop (SHP-08) */
export class ProductPinDto {
  @IsBoolean({ message: 'pinned phải là true hoặc false.' })
  pinned!: boolean;
}

export const BULK_ACTIONS = ['SHOW', 'HIDE', 'PIN', 'UNPIN', 'ADD_TO_GROUP', 'PRICE'] as const;

/** Thao tác nhiều sản phẩm một lần (SHP-12) */
export class BulkProductsDto {
  @IsArray({ message: 'Danh sách sản phẩm không hợp lệ.' })
  @ArrayMinSize(1, { message: 'Chọn ít nhất 1 sản phẩm.' })
  @ArrayMaxSize(100, { message: 'Mỗi lần tối đa 100 sản phẩm.' })
  @ArrayUnique({ message: 'Sản phẩm bị trùng.' })
  @IsUUID('all', { each: true, message: 'Sản phẩm không hợp lệ.' })
  ids!: string[];

  @IsIn(BULK_ACTIONS, { message: 'Thao tác không hợp lệ.' })
  action!: (typeof BULK_ACTIONS)[number];

  /** ADD_TO_GROUP: nhóm hàng của shop */
  @IsOptional()
  @IsUUID('all', { message: 'Nhóm hàng không hợp lệ.' })
  groupId?: string;

  /** PRICE: tăng (dương) hoặc giảm (âm) bao nhiêu %, giá mới làm tròn tới nghìn đồng */
  @IsOptional()
  @IsInt({ message: 'Phần trăm phải là số nguyên.' })
  @Min(-90, { message: 'Giảm tối đa 90%.' })
  @Max(500, { message: 'Tăng tối đa 500%.' })
  percent?: number;
}

/** Điều chỉnh tồn kho một biến thể (INV-01) */
export class StockAdjustDto {
  /** Số thay đổi, khác 0: dương = nhập thêm, âm = bớt */
  @IsInt({ message: 'Số thay đổi phải là số nguyên.' })
  @NotEquals(0, { message: 'Số thay đổi phải khác 0.' })
  // Không cần @Max: service so với tồn tối đa trước khi chạy câu SQL, số quá lớn trả 400 STOCK_TOO_LARGE (BM-06)
  change!: number;

  /** Lý do, ví dụ "Nhập thêm lô tháng 10" */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do.' })
  @MaxLength(200, { message: 'Lý do tối đa 200 ký tự.' })
  reason!: string;
}

/** Lọc danh sách sản phẩm của shop */
export class SellerProductQuery extends PageQuery {
  /** REMOVED = bị admin gỡ do vi phạm (P6) */
  @ApiPropertyOptional({ enum: ['ACTIVE', 'HIDDEN', 'REMOVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'HIDDEN', 'REMOVED'], { message: 'Trạng thái không hợp lệ.' })
  status?: 'ACTIVE' | 'HIDDEN' | 'REMOVED';

  /** Danh mục (cấp 1 thì gồm cả danh mục con) */
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục không hợp lệ.' })
  categoryId?: string;

  /** Tìm theo tên (không phân biệt hoa thường, có dấu hay không dấu) */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** Lọc lịch sử tồn kho */
export class StockHistoryQuery extends PageQuery {
  /** Chỉ một biến thể */
  @IsOptional()
  @IsUUID('all', { message: 'Biến thể không hợp lệ.' })
  variantId?: string;
}
