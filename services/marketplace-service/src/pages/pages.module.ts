import { Module } from '@nestjs/common';
import { AdminPagesController, PagesController } from './pages.controller';
import { PagesService } from './pages.service';

/** Trang nội dung do admin soạn (ADM-05) */
@Module({
  controllers: [PagesController, AdminPagesController],
  providers: [PagesService],
})
export class PagesModule {}
