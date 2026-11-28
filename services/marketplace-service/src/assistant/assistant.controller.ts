import {
  Body,
  Controller,
  Get,
  HttpCode,
  Logger,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  ParseIdPipe,
  Public,
  RequirePermissions,
  type AuthUser,
} from '@san/nest-common';
import type { Response } from 'express';
import {
  AssistantService,
  type AssistantChatView,
  type AssistantEvent,
  type AssistantMessageView,
  type AssistantStatus,
} from './assistant.service';
import { AskAssistantDto, AssistantFeedbackDto } from './dto/assistant.dto';

/** Trợ lý AI tư vấn mua hàng (AI-01..04). Hỏi đáp cần đăng nhập */
@ApiTags('Trợ lý AI')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  private readonly logger = new Logger('Trợ lý AI');

  constructor(private readonly assistant: AssistantService) {}

  /** Trợ lý có bật không, còn bao nhiêu câu hỏi hôm nay (chưa đăng nhập: chỉ biết bật hay không) */
  @Public()
  @Get('status')
  status(@CurrentUser() user: AuthUser | undefined): Promise<AssistantStatus> {
    return this.assistant.status(user ?? null);
  }

  /** Cuộc trò chuyện gần nhất của tôi (null nếu chưa có), kèm thẻ sản phẩm lấy giá mới từ database */
  @Get('chats/current')
  current(@CurrentUser() user: AuthUser): Promise<AssistantChatView | null> {
    return this.assistant.current(user);
  }

  /** Mở cuộc trò chuyện mới */
  @Post('chats')
  @ApiResponse({ status: 503, description: 'ASSISTANT_DISABLED, ASSISTANT_NOT_CONFIGURED' })
  create(@CurrentUser() user: AuthUser): Promise<AssistantChatView> {
    return this.assistant.create(user);
  }

  /**
   * Gửi câu hỏi. Trả về dần dạng NDJSON (mỗi dòng một sự kiện): status (đang chạy công cụ), text (mảnh chữ),
   * reset (xóa chữ đã hiện, khi chuyển model dự phòng), cards, orders, done (câu trả lời đã lưu), error.
   */
  @Post('chats/:chatId/messages')
  @HttpCode(200)
  @ApiProduces('application/x-ndjson')
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED, QUESTION_TOO_LONG' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND: không có cuộc trò chuyện của bạn' })
  @ApiResponse({ status: 409, description: 'CHAT_FULL, ASSISTANT_BUSY' })
  @ApiResponse({ status: 429, description: 'DAILY_LIMIT' })
  @ApiResponse({ status: 503, description: 'ASSISTANT_DISABLED, ASSISTANT_NOT_CONFIGURED' })
  async ask(
    @CurrentUser() user: AuthUser,
    @Param('chatId', ParseIdPipe) chatId: string,
    @Body() dto: AskAssistantDto,
    @Res() res: Response,
  ): Promise<void> {
    // Lỗi kiểm tra (giới hạn, quyền…) ném ra ở đây, trả mã HTTP như mọi API khác
    const prepared = await this.assistant.prepare(user, chatId, dto.text, dto.productId);

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    // NGINX (image web) không gom phản hồi lại, để chữ hiện dần
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });
    const emit = (e: AssistantEvent) => {
      if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(e)}\n`);
    };
    try {
      await this.assistant.answer(prepared, emit, abort.signal);
    } catch (e) {
      await this.assistant.release(chatId);
      emit({
        type: 'error',
        code: 'ASSISTANT_FAILED',
        message: 'Trợ lý gặp lỗi khi trả lời. Bạn thử lại nhé.',
      });
      this.logger.error(`Trả lời chat ${chatId} lỗi: ${(e as Error).message}`, (e as Error).stack);
    } finally {
      res.end();
    }
  }

  /** Đánh giá một câu trả lời (hữu ích / không hữu ích); null = bỏ đánh giá */
  @Put('chats/:chatId/messages/:index/feedback')
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  feedback(
    @CurrentUser() user: AuthUser,
    @Param('chatId', ParseIdPipe) chatId: string,
    @Param('index', ParseIntPipe) index: number,
    @Body() dto: AssistantFeedbackDto,
  ): Promise<AssistantMessageView> {
    return this.assistant.feedback(user, chatId, index, dto.value);
  }
}

/** Thống kê trợ lý cho admin (AI-05) */
@ApiTags('Admin: trợ lý AI')
@ApiBearerAuth()
@RequirePermissions('SYSTEM')
@Controller('admin/assistant')
export class AdminAssistantController {
  constructor(private readonly assistant: AssistantService) {}

  /** Số câu hỏi hôm nay và 7 ngày, tỉ lệ hữu ích, thời gian trả lời, các câu trả lời bị chê gần đây */
  @Get('stats')
  stats(): ReturnType<AssistantService['stats']> {
    return this.assistant.stats();
  }
}
