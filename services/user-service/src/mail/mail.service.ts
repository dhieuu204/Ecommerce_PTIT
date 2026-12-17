import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../config';
import { renderMail, type MailBody, type MailSite } from './mail-layout';

/** Thông tin sàn đã lấy dùng lại trong bao lâu */
const BRAND_TTL_MS = 10 * 60_000;
/** Chờ marketplace tối đa bao lâu; chậm hơn thì gửi với tên trong MAIL_FROM */
const BRAND_TIMEOUT_MS = 1500;

/** Thay tên hiển thị của địa chỉ gửi, giữ nguyên email: "Cũ <a@b.c>" + "Mới" → "Mới" <a@b.c> */
export function withSenderName(from: string, name: string | null): string {
  if (!name) return from;
  const address = /<([^<>]+)>/.exec(from)?.[1] ?? from.trim();
  return `"${name.replace(/["\\<>\r\n]/g, '')}" <${address}>`;
}

export interface MailMessage {
  to: string;
  subject: string;
  /** Nội dung theo khung chung (mail-layout.ts): lời chào, đoạn văn, mã, nút, chân thư */
  body: MailBody;
}

/** Tên sàn khi chưa lấy được từ marketplace: tên trong MAIL_FROM ("HK Shop <…>") */
export function senderName(from: string): string {
  return /^"?([^"<]+?)"?\s*</.exec(from)?.[1]?.trim() || 'HK Shop';
}

/**
 * Gửi email (mã xác minh, đặt lại mật khẩu, đổi email, thư mời quản trị viên, thông báo) theo khung chung.
 * Khi dev gửi vào Mailpit (hộp thư giả, xem ở http://localhost:8025); khi demo dùng Gmail SMTP.
 * Không ghi nội dung mail (có mã) ra log.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: Transporter;
  private site: { value: MailSite | null; at: number } = { value: null, at: 0 };

  constructor(private readonly config: AppConfig) {}

  async send(message: MailMessage): Promise<void> {
    this.transporter ??= createTransport(this.config.smtpUrl);
    const site = await this.siteInfo();
    const { text, html } = renderMail(message.body, site);
    await this.transporter.sendMail({
      from: withSenderName(this.config.mailFrom, site.name),
      to: message.to,
      subject: message.subject,
      text,
      html,
    });
    const fake = this.config.smtpUrl.includes(':1025') ? ' (hộp thư giả Mailpit)' : '';
    // Tiêu đề có thể chứa mã 6 số: che đi trước khi ghi log
    this.logger.log(`Đã gửi mail "${message.subject.replace(/\d{4,}/g, '******')}"${fake}`);
  }

  /** Tên sàn, hotline, email admin đặt ở marketplace (ADM-06); lỗi thì dùng bản cũ hoặc tên trong MAIL_FROM */
  private async siteInfo(): Promise<MailSite> {
    const fallback = { name: senderName(this.config.mailFrom), hotline: null, email: null };
    if (Date.now() - this.site.at < BRAND_TTL_MS) return this.site.value ?? fallback;
    try {
      const res = await fetch(`${this.config.marketplaceApiUrl}/site`, {
        signal: AbortSignal.timeout(BRAND_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as {
        brand?: { name?: string };
        contact?: { hotline?: string | null; email?: string | null };
      };
      this.site = {
        value: {
          name: body.brand?.name || fallback.name,
          hotline: body.contact?.hotline ?? null,
          email: body.contact?.email ?? null,
        },
        at: Date.now(),
      };
    } catch {
      // Không lấy được thì thử lại sau một phút, không làm chậm từng mail
      this.site = { ...this.site, at: Date.now() - BRAND_TTL_MS + 60_000 };
    }
    return this.site.value ?? fallback;
  }
}
