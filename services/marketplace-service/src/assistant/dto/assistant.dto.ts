import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';

/** Câu hỏi gửi trợ lý. Độ dài tối đa thật là cấu hình assistant_question_max_chars (kiểm ở service) */
export class AskAssistantDto {
  @ApiProperty({ example: 'Điện thoại dưới 10 triệu chụp ảnh đẹp' })
  @IsString({ message: 'Câu hỏi phải là chữ.' })
  @MaxLength(2000, { message: 'Câu hỏi quá dài.' })
  text!: string;

  /** Sản phẩm khách đang xem (hỏi ở trang sản phẩm): trợ lý hiểu "máy này" là sản phẩm đó */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Mã sản phẩm không hợp lệ.' })
  productId?: string;
}

/** Đánh giá một câu trả lời: hữu ích, không hữu ích, hoặc bỏ đánh giá (null) */
export class AssistantFeedbackDto {
  @ApiProperty({ enum: ['up', 'down'], nullable: true })
  @ValidateIf((_, v) => v !== null)
  @IsIn(['up', 'down'], { message: 'Đánh giá không hợp lệ.' })
  value!: 'up' | 'down' | null;
}
