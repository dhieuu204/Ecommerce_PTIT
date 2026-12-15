import { ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_DB_INT, PageQuery } from '@san/nest-common';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateBy,
} from 'class-validator';
import { parseSpecSelection } from '../specs';

/** Tham số `specs`: JSON {"ram":["8 GB"]}, tối đa 10 thông số, mỗi thông số 10 giá trị */
const IsSpecSelection = () =>
  ValidateBy({
    name: 'isSpecSelection',
    validator: {
      validate: (v: unknown) => typeof v === 'string' && parseSpecSelection(v) !== null,
      defaultMessage: () => 'Bộ lọc thông số không hợp lệ.',
    },
  });

/** Tham số đường dẫn "true"/"false" thành boolean; giá trị khác giữ nguyên để báo lỗi */
const toBool = (value: unknown) => (value === 'true' ? true : value === 'false' ? false : value);

export const PRODUCT_SORTS = [
  'relevance',
  'newest',
  'price_asc',
  'price_desc',
  'best_selling',
  // P6 (SRC-01): sao trung bình cao trước, bằng nhau thì nhiều đánh giá trước, chưa có đánh giá xếp cuối
  'rating',
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const SHOP_SORTS = ['best_selling', 'rating', 'newest'] as const;
export type ShopSort = (typeof SHOP_SORTS)[number];

/** Danh sách shop đang bán (trang chủ, "Shop liên quan", trang Tất cả shop) */
export class ShopListQuery extends PageQuery {
  /** Từ khóa: khớp tên shop hoặc sản phẩm shop đang bán, có dấu hay không dấu đều được */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100, { message: 'Từ khóa tối đa 100 ký tự.' })
  q?: string;

  /** Nơi bán, đúng nhãn trong `facets.locations` (ví dụ "Hà Nội", "TP.HCM") */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  location?: string;

  /** Chỉ shop có nhãn "Chính hãng" (SHP-05) */
  @IsOptional()
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => toBool(obj[key]))
  @IsBoolean({ message: 'Giá trị shop chính hãng không hợp lệ.' })
  official?: boolean;

  /** best_selling (mặc định): bán chạy; rating: sao cao; newest: mới tham gia */
  @ApiPropertyOptional({ enum: SHOP_SORTS })
  @IsOptional()
  @IsIn(SHOP_SORTS, { message: 'Cách sắp xếp không hợp lệ.' })
  sort?: ShopSort;

  /** Kèm bao nhiêu sản phẩm bán chạy của mỗi shop (0–6, mặc định 0) */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Số sản phẩm kèm theo phải là số nguyên từ 0 đến 6.' })
  @Min(0, { message: 'Số sản phẩm kèm theo phải là số nguyên từ 0 đến 6.' })
  @Max(6, { message: 'Số sản phẩm kèm theo phải là số nguyên từ 0 đến 6.' })
  products?: number;
}

/** Tìm và lọc hàng đang bán (SRC-01, CAT-04) */
export class ProductSearchQuery extends PageQuery {
  /** Từ khóa: có dấu hay không dấu đều được, khớp đầu từ ("ip" ra "iPhone") */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100, { message: 'Từ khóa tối đa 100 ký tự.' })
  q?: string;

  /** Danh mục; cấp 1 thì gồm mọi danh mục con */
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục không hợp lệ.' })
  categoryId?: string;

  /** Giá thấp nhất của sản phẩm từ (đồng) */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Giá phải là số nguyên.' })
  @Min(0, { message: 'Giá không được âm.' })
  @Max(MAX_DB_INT, { message: 'Giá quá lớn.' })
  minPrice?: number;

  /** Giá thấp nhất của sản phẩm đến (đồng) */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Giá phải là số nguyên.' })
  @Min(0, { message: 'Giá không được âm.' })
  @Max(MAX_DB_INT, { message: 'Giá quá lớn.' })
  maxPrice?: number;

  /** Chỉ hàng của một shop (trang shop) */
  @IsOptional()
  @IsUUID('all', { message: 'Shop không hợp lệ.' })
  shopId?: string;

  /** Chỉ hàng trong một nhóm của shop (SHP-08); không chọn cách sắp xếp thì theo thứ tự shop xếp */
  @IsOptional()
  @IsUUID('all', { message: 'Nhóm hàng không hợp lệ.' })
  groupId?: string;

  /** Chỉ hàng shop ghim, ghim sau đứng trước (SHP-08) */
  @IsOptional()
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => toBool(obj[key]))
  @IsBoolean({ message: 'Giá trị hàng ghim không hợp lệ.' })
  pinned?: boolean;

  /** Sao trung bình (làm tròn 1 chữ số) từ số này trở lên, 1–5; sản phẩm chưa có đánh giá không ra (P6) */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Số sao phải là số nguyên từ 1 đến 5.' })
  @Min(1, { message: 'Số sao phải là số nguyên từ 1 đến 5.' })
  @Max(5, { message: 'Số sao phải là số nguyên từ 1 đến 5.' })
  minRating?: number;

  /**
   * Lọc theo hãng: một hoặc nhiều mã cách nhau bởi dấu phẩy, tối đa 10 ("samsung,xiaomi"; mã trong
   * `search.facets.brands` hoặc GET /products/filters). Hàng của hãng nào trong số đã chọn cũng ra.
   */
  @IsOptional()
  @IsString()
  @MaxLength(700)
  brand?: string;

  /** Lọc theo thông số (CAT-06): JSON mã ô → các giá trị, ví dụ {"ram":["8 GB","12 GB"]} */
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @IsSpecSelection()
  specs?: string;

  /** Lọc theo nơi gửi hàng (giá trị trong `search.facets.locations`), chỉ có tác dụng khi có q */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  location?: string;

  /** Hàng mới hoặc hàng cũ, chỉ có tác dụng khi có q */
  @ApiPropertyOptional({ enum: ['new', 'used'] })
  @IsOptional()
  @IsIn(['new', 'used'], { message: 'Tình trạng hàng không hợp lệ.' })
  condition?: 'new' | 'used';

  /** Chỉ hàng còn bán được, chỉ có tác dụng khi có q */
  @IsOptional()
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => toBool(obj[key]))
  @IsBoolean({ message: 'Giá trị còn hàng không hợp lệ.' })
  inStock?: boolean;

  /** Chỉ hàng của shop có nhãn "Chính hãng" (SHP-05), chỉ có tác dụng khi có q */
  @IsOptional()
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => toBool(obj[key]))
  @IsBoolean({ message: 'Giá trị shop chính hãng không hợp lệ.' })
  official?: boolean;

  /** Tìm đúng chữ đã gõ: không sửa chính tả, không nới điều kiện */
  @IsOptional()
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => toBool(obj[key]))
  @IsBoolean({ message: 'Giá trị tìm chính xác không hợp lệ.' })
  exact?: boolean;

  /** Mặc định: relevance khi có q, newest khi không có */
  @ApiPropertyOptional({ enum: PRODUCT_SORTS })
  @IsOptional()
  @IsIn(PRODUCT_SORTS, { message: 'Cách sắp xếp không hợp lệ.' })
  sort?: ProductSort;
}

/** Các giá trị lọc được của một danh mục (CAT-05, CAT-06); gửi kèm bộ lọc đang chọn để đếm theo */
export class ProductFiltersQuery {
  @IsUUID('all', { message: 'Danh mục không hợp lệ.' })
  categoryId!: string;

  /** Như tham số `brand` của GET /products (nhiều mã cách nhau bởi dấu phẩy) */
  @IsOptional()
  @IsString()
  @MaxLength(700)
  brand?: string;

  /** Như tham số `specs` của GET /products */
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @IsSpecSelection()
  specs?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Giá phải là số nguyên.' })
  @Min(0, { message: 'Giá không được âm.' })
  @Max(MAX_DB_INT, { message: 'Giá quá lớn.' })
  minPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Giá phải là số nguyên.' })
  @Min(0, { message: 'Giá không được âm.' })
  @Max(MAX_DB_INT, { message: 'Giá quá lớn.' })
  maxPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Số sao phải là số nguyên từ 1 đến 5.' })
  @Min(1, { message: 'Số sao phải là số nguyên từ 1 đến 5.' })
  @Max(5, { message: 'Số sao phải là số nguyên từ 1 đến 5.' })
  minRating?: number;
}
