import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQuery } from '@san/nest-common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import type { NotificationArea } from '../../../generated/prisma';

export const NOTIFICATION_AREAS = ['BUYER', 'SELLER', 'AFFILIATE'] as const;

/** Chỉ thông báo của một khu (tài liệu 28); bỏ trống = mọi khu */
export class NotificationAreaQuery {
  @ApiPropertyOptional({ enum: NOTIFICATION_AREAS })
  @IsOptional()
  @IsIn(NOTIFICATION_AREAS, { message: 'Khu không hợp lệ.' })
  area?: NotificationArea;
}

export class NotificationsQuery extends PageQuery {
  /** true: chỉ thông báo chưa đọc */
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' || value === true
      ? true
      : value === 'false' || value === false
        ? false
        : value,
  )
  @IsBoolean({ message: 'unread phải là true hoặc false.' })
  unread?: boolean;

  /** Chỉ thông báo của một khu (tài liệu 28) */
  @ApiPropertyOptional({ enum: NOTIFICATION_AREAS })
  @IsOptional()
  @IsIn(NOTIFICATION_AREAS, { message: 'Khu không hợp lệ.' })
  area?: NotificationArea;
}

/** Một thông báo trên chuông và trang "Thông báo" */
export class NotificationView {
  id!: string;
  /** Loại, ví dụ ORDER_DELIVERED (docs/phan-tich/13-quyet-dinh-p6.md mục 3) */
  type!: string;
  /** Khu hiện thông báo: BUYER (khu mua hàng), SELLER (Kênh người bán), AFFILIATE (khu Cộng tác viên) */
  area!: NotificationArea;
  title!: string;
  content!: string;
  /** Đường dẫn trên web khi bấm vào; null = không có trang để mở */
  link!: string | null;
  /** Đã đọc chưa */
  read!: boolean;
  readAt!: Date | null;
  createdAt!: Date;
}

export class UnreadCountView {
  /** Số thông báo chưa đọc */
  count!: number;
}
