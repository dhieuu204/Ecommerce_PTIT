import { AppError } from '@san/nest-common';
import { plainToInstance, Transform, Type } from 'class-transformer';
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
  Matches,
  Max,
  MaxLength,
  Min,
  validateSync,
  ValidateNested,
  type ValidationError,
} from 'class-validator';
import type { SectionType } from '../../generated/prisma';
import { INTERNAL_PATH, INTERNAL_PATH_MESSAGE, trim, trimOrNull } from '../common/content-rules';

/** Cách sắp xếp hàng trong khối sản phẩm */
export const SECTION_SORTS = [
  'best_selling',
  'newest',
  'rating',
  'price_asc',
  'price_desc',
] as const;

/** Khối không có gì để đặt ngoài tiêu đề */
class EmptyConfig {}

class ShopsConfig {
  /** Tự chọn shop; để trống thì lấy shop bán chạy */
  @IsOptional()
  @IsArray({ message: 'Danh sách shop không hợp lệ.' })
  @ArrayMaxSize(20, { message: 'Chọn tối đa 20 shop.' })
  @ArrayUnique({ message: 'Shop bị trùng.' })
  @IsUUID('all', { each: true, message: 'Shop không hợp lệ.' })
  shopIds?: string[];

  /** Số shop hiện khi không tự chọn */
  @IsOptional()
  @IsInt({ message: 'Số shop phải là số nguyên.' })
  @Min(2, { message: 'Hiện ít nhất 2 shop.' })
  @Max(20, { message: 'Hiện tối đa 20 shop.' })
  limit?: number;
}

class SpotlightConfig {
  /** Sản phẩm tiêu điểm; để trống thì lấy hàng bán chạy có nhiều màu */
  @IsOptional()
  @IsUUID('all', { message: 'Sản phẩm không hợp lệ.' })
  productId?: string | null;
}

class ProductsConfig {
  /** Tự chọn sản phẩm (giữ thứ tự); để trống thì lấy theo danh mục và cách sắp xếp */
  @IsOptional()
  @IsArray({ message: 'Danh sách sản phẩm không hợp lệ.' })
  @ArrayMaxSize(20, { message: 'Chọn tối đa 20 sản phẩm.' })
  @ArrayUnique({ message: 'Sản phẩm bị trùng.' })
  @IsUUID('all', { each: true, message: 'Sản phẩm không hợp lệ.' })
  productIds?: string[];

  /** Danh mục; để trống là mọi danh mục */
  @IsOptional()
  @IsUUID('all', { message: 'Danh mục không hợp lệ.' })
  categoryId?: string | null;

  @IsOptional()
  @IsIn(SECTION_SORTS, { message: 'Cách sắp xếp không hợp lệ.' })
  sort?: (typeof SECTION_SORTS)[number];

  /** Số hàng thẻ trên màn lớn */
  @IsOptional()
  @IsIn([1, 2], { message: 'Số hàng là 1 hoặc 2.' })
  rows?: 1 | 2;
}

/** Khối sản phẩm ở trang shop (SHP-08): tự chọn > nhóm hàng > hàng ghim > danh mục và cách sắp xếp */
class ShopProductsConfig extends ProductsConfig {
  /** Nhóm hàng riêng của shop */
  @IsOptional()
  @IsUUID('all', { message: 'Nhóm hàng không hợp lệ.' })
  groupId?: string | null;

  /** Chỉ hàng shop ghim */
  @IsOptional()
  @IsBoolean({ message: 'Lựa chọn hàng ghim không hợp lệ.' })
  pinned?: boolean;
}

class PromoProductsConfig {
  @IsOptional()
  @IsArray({ message: 'Danh sách sản phẩm không hợp lệ.' })
  @ArrayMaxSize(4, { message: 'Chọn tối đa 4 sản phẩm.' })
  @ArrayUnique({ message: 'Sản phẩm bị trùng.' })
  @IsUUID('all', { each: true, message: 'Sản phẩm không hợp lệ.' })
  productIds?: string[];

  @IsOptional()
  @IsUUID('all', { message: 'Danh mục không hợp lệ.' })
  categoryId?: string | null;

  /** Ảnh ô quảng cáo; để trống thì dùng banner vị trí LAPTOP, chưa có thì nền tối */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  /** Chữ lớn trên ô; để trống thì ghi tên danh mục */
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(60, { message: 'Chữ lớn tối đa 60 ký tự.' })
  heading?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @MaxLength(150, { message: 'Dòng mô tả tối đa 150 ký tự.' })
  text?: string | null;

  /** Trang mở khi bấm ô; để trống thì mở danh mục */
  @IsOptional()
  @Transform(trimOrNull)
  @Matches(INTERNAL_PATH, { message: INTERNAL_PATH_MESSAGE })
  @MaxLength(300)
  link?: string | null;
}

class SectionImage {
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng tải ảnh.' })
  @MaxLength(500)
  imageUrl!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mô tả ảnh.' })
  @MaxLength(150, { message: 'Mô tả ảnh tối đa 150 ký tự.' })
  alt!: string;

  @Transform(trim)
  @Matches(INTERNAL_PATH, { message: INTERNAL_PATH_MESSAGE })
  @MaxLength(300)
  link!: string;
}

class ImagesConfig {
  @IsArray({ message: 'Vui lòng thêm ảnh.' })
  @ArrayMinSize(1, { message: 'Cần ít nhất 1 ảnh.' })
  @ArrayMaxSize(4, { message: 'Tối đa 4 ảnh một khối.' })
  @ValidateNested({ each: true })
  @Type(() => SectionImage)
  images!: SectionImage[];
}

class TextConfig {
  /** Định dạng đơn giản như trang nội dung (#, -, **đậm**, [chữ](link)) */
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập nội dung.' })
  @MaxLength(5000, { message: 'Nội dung tối đa 5.000 ký tự.' })
  content!: string;
}

const CONFIG: Record<SectionType, new () => object> = {
  HERO: EmptyConfig,
  VOUCHERS: EmptyConfig,
  CATEGORIES: EmptyConfig,
  FLASH_SALE: EmptyConfig,
  FEATURED_SHOPS: EmptyConfig,
  SHOPS: ShopsConfig,
  SPOTLIGHT: SpotlightConfig,
  PRODUCTS: ProductsConfig,
  PROMO_PRODUCTS: PromoProductsConfig,
  IMAGES: ImagesConfig,
  TEXT: TextConfig,
};

/** Loại khối dùng được ở trang shop (SHP-08) */
const SHOP_CONFIG: Partial<Record<SectionType, new () => object>> = {
  VOUCHERS: EmptyConfig,
  CATEGORIES: EmptyConfig,
  PRODUCTS: ShopProductsConfig,
  IMAGES: ImagesConfig,
  TEXT: TextConfig,
};

export const SHOP_TYPES = Object.keys(SHOP_CONFIG) as SectionType[];

/** Các khối chỉ nên có một trên một trang */
export const SINGLE_TYPES: SectionType[] = [
  'HERO',
  'VOUCHERS',
  'CATEGORIES',
  'FLASH_SALE',
  'FEATURED_SHOPS',
  'SPOTLIGHT',
];

/** Cấu hình đã kiểm của một khối (mỗi loại dùng một phần các trường) */
export interface SectionConfig {
  shopIds?: string[];
  limit?: number;
  productId?: string | null;
  productIds?: string[];
  categoryId?: string | null;
  sort?: (typeof SECTION_SORTS)[number];
  rows?: 1 | 2;
  /** Trang shop: nhóm hàng của shop, hoặc hàng ghim */
  groupId?: string | null;
  pinned?: boolean;
  imageUrl?: string | null;
  heading?: string | null;
  text?: string | null;
  link?: string | null;
  images?: Array<{ imageUrl: string; alt: string; link: string }>;
  content?: string;
}

/** Câu lỗi đầu tiên của mỗi ô, kể cả ô lồng nhau (images.0.alt) */
function fields(errors: ValidationError[], prefix = 'config'): Record<string, string> {
  return Object.assign(
    {},
    ...errors.map((e) => {
      const path = `${prefix}.${e.property}`;
      const message = Object.values(e.constraints ?? {})[0];
      return { ...(message ? { [path]: message } : {}), ...fields(e.children ?? [], path) };
    }),
  ) as Record<string, string>;
}

/** Kiểm cấu hình theo loại khối, bỏ trường thừa. Sai → 400 VALIDATION_ERROR kèm ô sai */
export function parseSectionConfig(type: SectionType, raw: unknown): SectionConfig {
  return parse(CONFIG[type], raw);
}

/** Như trên, cho trang shop */
export function parseShopSectionConfig(type: SectionType, raw: unknown): SectionConfig {
  return parse(SHOP_CONFIG[type] ?? EmptyConfig, raw);
}

function parse(config: new () => object, raw: unknown): SectionConfig {
  const plain = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const instance = plainToInstance(config, plain);
  // forbidUnknownValues: khối không có gì để đặt (EmptyConfig) không có luật kiểm nào vẫn hợp lệ
  const errors = validateSync(instance, { whitelist: true, forbidUnknownValues: false });
  if (errors.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', { fields: fields(errors) });
  }
  return JSON.parse(JSON.stringify(instance)) as SectionConfig;
}

/** Mọi ảnh trong cấu hình (để kiểm ảnh tải từ sàn) */
export function sectionImages(config: SectionConfig): string[] {
  return [config.imageUrl, ...(config.images ?? []).map((i) => i.imageUrl)].filter(
    (u): u is string => !!u,
  );
}
