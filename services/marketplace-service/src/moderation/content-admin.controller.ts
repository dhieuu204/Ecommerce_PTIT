import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ParseIdPipe, RequirePermissions } from '@san/nest-common';
import type { Page } from '@san/shared';
import {
  ContentAdminService,
  type AdminProductDetail,
  type AdminProductPage,
  type AdminReviewRow,
} from './content-admin.service';
import { AdminProductsQuery, AdminReviewsQuery } from './dto/content-admin.dto';

const notFound = ApiResponse({ status: 404, description: 'NOT_FOUND' });

/** Admin xem mọi sản phẩm và đánh giá (MOD-02, MOD-03). Gỡ/khôi phục gọi approval-service */
@ApiTags('Admin: kiểm duyệt nội dung')
@ApiBearerAuth()
@RequirePermissions('MODERATION')
@Controller('admin')
export class ContentAdminController {
  constructor(private readonly content: ContentAdminService) {}

  /** Mọi sản phẩm (đang bán, đang ẩn, đã gỡ), mới đăng trước; kèm số theo trạng thái */
  @Get('products')
  products(@Query() q: AdminProductsQuery): Promise<AdminProductPage> {
    return this.content.products(q);
  }

  @Get('products/:productId')
  @notFound
  product(@Param('productId', ParseIdPipe) id: string): Promise<AdminProductDetail> {
    return this.content.product(id);
  }

  /** Mọi đánh giá, mới nhất trước; tên người viết hiện đầy đủ */
  @Get('reviews')
  reviews(@Query() q: AdminReviewsQuery): Promise<Page<AdminReviewRow>> {
    return this.content.reviews(q);
  }

  @Get('reviews/:reviewId')
  @notFound
  review(@Param('reviewId', ParseIdPipe) id: string): Promise<AdminReviewRow> {
    return this.content.review(id);
  }
}
