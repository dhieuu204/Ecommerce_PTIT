import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQuery } from '@san/nest-common';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** USABLE: còn dùng được (gồm cả sắp diễn ra); USED: đã dùng hết lượt của mình; EXPIRED: hết hạn hoặc hết lượt */
export const WALLET_TABS = ['USABLE', 'USED', 'EXPIRED'] as const;
export type WalletTab = (typeof WALLET_TABS)[number];

export class MyVouchersQuery extends PageQuery {
  @ApiPropertyOptional({ enum: WALLET_TABS, default: 'USABLE' })
  @IsOptional()
  @IsIn(WALLET_TABS, { message: 'Tab không hợp lệ.' })
  tab: WalletTab = 'USABLE';
}

export class SaveVoucherDto {
  /** Mã voucher (không phân biệt hoa thường) */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString({ message: 'Mã voucher phải là chữ.' })
  @IsNotEmpty({ message: 'Vui lòng nhập mã voucher.' })
  @MaxLength(20, { message: 'Mã voucher dài tối đa 20 ký tự.' })
  code!: string;
}
