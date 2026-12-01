import { Controller, HttpCode, Logger, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppError, CurrentUser, RequirePermissions, type AuthUser } from '@san/nest-common';
import { randomUUID } from 'node:crypto';
import { AppConfig } from '../config';
import { PrismaService } from '../prisma.service';
import { requireSellerShop } from '../products/seller-shop';
import { detectImageType, type ImageType } from './image-type';
import { StorageService } from './storage.service';

/** Thư mục logo của một người trong bucket công khai; khi nộp hồ sơ shop kiểm logo nằm trong đây. */
export const shopLogoPrefix = (userId: string) => `shop-logos/${userId}/`;

/** Thư mục ảnh bìa gian hàng của một người; khi lưu hồ sơ shop kiểm ảnh nằm trong đây (SHP-07). */
export const shopCoverPrefix = (userId: string) => `shop-covers/${userId}/`;

/** Thư mục ảnh sản phẩm của một người; khi lưu sản phẩm kiểm mọi ảnh nằm trong đây (CAT-02). */
export const productImagePrefix = (userId: string) => `product-images/${userId}/`;

/** Thư mục ảnh bằng chứng trả hàng của một người, trong bucket riêng tư (P5: RET-01, DIS-01). */
export const returnImagePrefix = (userId: string) => `return-images/${userId}/`;

/** Thư mục ảnh đánh giá của một người, bucket công khai; khi gửi đánh giá kiểm ảnh nằm trong đây (P6: ENG-01). */
export const reviewImagePrefix = (userId: string) => `review-images/${userId}/`;

/** Thư mục ảnh khối trang shop của một người; khi lưu khối kiểm ảnh nằm trong đây (SHP-08) */
export const shopPagePrefix = (userId: string) => `shop-pages/${userId}/`;

/** Thư mục ảnh banner trang chủ; khi lưu banner kiểm ảnh nằm trong đây (ADM-03) */
export const BANNER_IMAGE_PREFIX = 'banners/';

/**
 * Thư mục ảnh đại diện của một người (ACC-06). user-service kiểm ảnh nằm trong đây khi lưu hồ sơ, nên đổi
 * tên thư mục thì sửa cả user-service.
 */
export const avatarPrefix = (userId: string) => `avatars/${userId}/`;

/** Thư mục ảnh danh mục và logo thương hiệu; khi lưu kiểm ảnh nằm trong đây (CAT-05, CAT-06) */
export const CATALOG_IMAGE_PREFIX = 'catalog/';

/** Giới hạn cứng khi nhận file, lớn hơn mức cho phép để còn trả câu báo lỗi tiếng Việt */
const HARD_LIMIT_BYTES = 10 * 1024 * 1024;

@ApiTags('Tải ảnh')
@ApiBearerAuth()
@Controller('uploads')
export class UploadsController {
  private readonly logger = new Logger(UploadsController.name);

  constructor(
    private readonly storage: StorageService,
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  /** Tải logo shop: JPG/PNG/WebP, tối đa 2 MB. Trả đường dẫn ảnh để gửi kèm hồ sơ shop (SHP-01) */
  @Post('shop-logo')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async shopLogo(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    return this.save(
      file,
      shopLogoPrefix(user.id),
      this.config.logoMaxMb,
      'Vui lòng chọn ảnh logo.',
    );
  }

  /**
   * Tải ảnh đại diện: JPG/PNG/WebP, tối đa 2 MB. Ai đăng nhập cũng tải được. Trả đường dẫn ảnh để lưu bằng
   * PATCH /me của user-service (ACC-06)
   */
  @Post('avatar')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async avatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    return this.save(
      file,
      avatarPrefix(user.id),
      this.config.logoMaxMb,
      'Vui lòng chọn ảnh đại diện.',
    );
  }

  /**
   * Tải ảnh bìa gian hàng: JPG/PNG/WebP, tối đa 3 MB. Chỉ chủ shop đã được duyệt. Trả đường dẫn ảnh để lưu
   * bằng PATCH /shops/me (SHP-07)
   */
  @Post('shop-cover')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 409, description: 'SHOP_NOT_ACTIVE: shop chưa được duyệt' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async shopCover(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    await requireSellerShop(this.prisma, user.id);
    return this.save(
      file,
      shopCoverPrefix(user.id),
      this.config.coverMaxMb,
      'Vui lòng chọn ảnh bìa.',
    );
  }

  /** Tải ảnh cho khối trang shop: JPG/PNG/WebP, tối đa 3 MB. Chỉ chủ shop đã được duyệt (SHP-08) */
  @Post('shop-page-image')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 409, description: 'SHOP_NOT_ACTIVE: shop chưa được duyệt' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async shopPageImage(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    await requireSellerShop(this.prisma, user.id);
    return this.save(file, shopPagePrefix(user.id), this.config.coverMaxMb, 'Vui lòng chọn ảnh.');
  }

  /**
   * Tải ảnh sản phẩm: JPG/PNG/WebP, tối đa 5 MB. Chỉ chủ shop đã được duyệt (kể cả đang bị đình chỉ).
   * Trả đường dẫn ảnh để gửi kèm khi lưu sản phẩm (CAT-02)
   */
  @Post('product-image')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 409, description: 'SHOP_NOT_ACTIVE: shop chưa được duyệt' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async productImage(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    await requireSellerShop(this.prisma, user.id);
    return this.save(
      file,
      productImagePrefix(user.id),
      this.config.productImageMaxMb,
      'Vui lòng chọn ảnh sản phẩm.',
    );
  }

  /**
   * Tải ảnh bằng chứng trả hàng/khiếu nại (người mua hoặc shop): JPG/PNG/WebP, tối đa 5 MB. Lưu bucket
   * riêng tư, trả mã ảnh để gửi kèm yêu cầu; xem lại qua GET /return-images/{mã} (có kiểm quyền)
   */
  @Post('return-image')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async returnImage(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ key: string }> {
    const type = this.check(file, this.config.returnImageMaxMb, 'Vui lòng chọn ảnh.');
    const key = `${returnImagePrefix(user.id)}${randomUUID()}.${type.ext}`;
    try {
      await this.storage.putPrivate(key, file!.buffer, type.mime);
    } catch (e) {
      this.logger.error(`Không lưu được ảnh vào MinIO: ${(e as Error).message}`);
      throw new AppError(503, 'STORAGE_UNAVAILABLE', 'Chưa lưu được ảnh, bạn thử lại sau ít phút.');
    }
    return { key };
  }

  /**
   * Tải ảnh đánh giá (người mua): JPG/PNG/WebP, tối đa 5 MB. Lưu bucket công khai, trả đường dẫn để gửi
   * kèm đánh giá (ENG-01)
   */
  @Post('review-image')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async reviewImage(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    return this.save(
      file,
      reviewImagePrefix(user.id),
      this.config.reviewImageMaxMb,
      'Vui lòng chọn ảnh.',
    );
  }

  /** Tải ảnh banner trang chủ: JPG/PNG/WebP, tối đa 3 MB. Trả đường dẫn để lưu banner (ADM-03) */
  @Post('banner-image')
  @RequirePermissions('SYSTEM')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async bannerImage(
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    return this.save(
      file,
      BANNER_IMAGE_PREFIX,
      this.config.bannerMaxMb,
      'Vui lòng chọn ảnh banner.',
    );
  }

  /** Tải ảnh danh mục hoặc logo thương hiệu: JPG/PNG/WebP, tối đa 2 MB (CAT-05, CAT-06) */
  @Post('catalog-image')
  @RequirePermissions('MODERATION')
  @HttpCode(201)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({ status: 400, description: 'FILE_REQUIRED, INVALID_IMAGE hoặc FILE_TOO_LARGE' })
  @ApiResponse({ status: 503, description: 'STORAGE_UNAVAILABLE: chưa lưu được ảnh' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_LIMIT_BYTES, files: 1 } }))
  async catalogImage(
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ url: string }> {
    return this.save(file, CATALOG_IMAGE_PREFIX, this.config.logoMaxMb, 'Vui lòng chọn ảnh.');
  }

  /** Kiểm loại và cỡ ảnh rồi lưu vào thư mục `prefix` trong bucket công khai */
  private async save(
    file: Express.Multer.File | undefined,
    prefix: string,
    maxMb: number,
    requiredMessage: string,
  ): Promise<{ url: string }> {
    const type = this.check(file, maxMb, requiredMessage);
    const key = `${prefix}${randomUUID()}.${type.ext}`;
    try {
      return { url: await this.storage.putPublic(key, file!.buffer, type.mime) };
    } catch (e) {
      this.logger.error(`Không lưu được ảnh vào MinIO: ${(e as Error).message}`);
      throw new AppError(503, 'STORAGE_UNAVAILABLE', 'Chưa lưu được ảnh, bạn thử lại sau ít phút.');
    }
  }

  /** Có file, đúng cỡ, đúng loại ảnh (nhận diện theo nội dung) */
  private check(
    file: Express.Multer.File | undefined,
    maxMb: number,
    requiredMessage: string,
  ): ImageType {
    if (!file) throw new AppError(400, 'FILE_REQUIRED', requiredMessage);
    if (file.size > maxMb * 1024 * 1024) {
      throw new AppError(400, 'FILE_TOO_LARGE', `Ảnh tối đa ${maxMb} MB.`);
    }
    const type = detectImageType(file.buffer);
    if (!type) throw new AppError(400, 'INVALID_IMAGE', 'Chỉ nhận ảnh JPG, PNG hoặc WebP.');
    return type;
  }
}
