import { Module } from '@nestjs/common';
import { UserClient } from '../clients/user.client';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';

/** Thông báo admin gửi cho một nhóm người dùng (MSG-03) */
@Module({
  controllers: [AnnouncementsController],
  providers: [AnnouncementsService, UserClient],
})
export class AnnouncementsModule {}
