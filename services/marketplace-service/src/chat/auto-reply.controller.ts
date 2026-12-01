import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppError, CurrentUser, type AuthUser } from '@san/nest-common';
import type { Prisma } from '../../generated/prisma';
import { foldText } from '../catalog/search/parse-query';
import { PrismaService } from '../prisma.service';
import { requireSellerShop } from '../products/seller-shop';
import { autoReplyOf, type AutoReplyConfig } from './auto-reply';
import { AutoReplyDto } from './dto/auto-reply.dto';

/** Trả lời chat tự động của shop (SHP-11) */
@ApiTags('Kênh người bán › Trả lời tự động')
@ApiBearerAuth()
@Controller('shops/me/auto-reply')
export class AutoReplyController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser): Promise<AutoReplyConfig> {
    const shop = await requireSellerShop(this.prisma, user.id);
    return autoReplyOf(shop.autoReply);
  }

  @Put()
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR: kèm ô sai, ví dụ faqs.1.question' })
  async save(@CurrentUser() user: AuthUser, @Body() dto: AutoReplyDto): Promise<AutoReplyConfig> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const fields: Record<string, string> = {};
    if (dto.away && dto.away.from === dto.away.to) {
      fields['away.to'] = 'Giờ bắt đầu và kết thúc phải khác nhau.';
    }
    const seen = new Set<string>();
    dto.faqs.forEach((f, i) => {
      const key = foldText(f.question)
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      if (seen.has(key)) fields[`faqs.${i}.question`] = 'Câu hỏi bị trùng.';
      seen.add(key);
    });
    if (Object.keys(fields).length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', { fields });
    }
    const config: AutoReplyConfig = {
      welcome: dto.welcome ?? null,
      away: dto.away ? { text: dto.away.text, from: dto.away.from, to: dto.away.to } : null,
      faqs: dto.faqs.map((f) => ({ question: f.question, answer: f.answer })),
    };
    await this.prisma.shop.update({
      where: { id: shop.id },
      data: { autoReply: config as unknown as Prisma.InputJsonObject },
    });
    return config;
  }
}
