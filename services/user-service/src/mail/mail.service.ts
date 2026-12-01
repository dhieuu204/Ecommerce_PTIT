import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../config';

/** Tên sàn đã lấy dùng lại trong bao lâu */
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
  text: string;
  /** Bản HTML (tùy chọn), ví dụ có nút mở trang trên web */
  html?: string;
}

/**
 * Gửi email (mã xác minh, mã đặt lại mật khẩu).
 * Khi dev gửi vào Mailpit (hộp thư giả, xem ở http://localhost:8025); khi demo dùng Gmail SMTP.
 * Không ghi nội dung mail (có mã) ra log.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: Transporter;
  private brand: { name: string | null; at: number } = { name: null, at: 0 };

  constructor(private readonly config: AppConfig) {}

  async send(message: MailMessage): Promise<void> {
    this.transporter ??= createTransport(this.config.smtpUrl);
    await this.transporter.sendMail({
      from: withSenderName(this.config.mailFrom, await this.brandName()),
      ...message,
    });
    const fake = this.config.smtpUrl.includes(':1025') ? ' (hộp thư giả Mailpit)' : '';
    // Tiêu đề có thể chứa mã 6 số: che đi trước khi ghi log
    this.logger.log(`Đã gửi mail "${message.subject.replace(/\d{4,}/g, '******')}"${fake}`);
  }

  /** Tên sàn admin đặt ở marketplace (ADM-06); lỗi thì dùng tên cũ hoặc tên trong MAIL_FROM */
  private async brandName(): Promise<string | null> {
    if (Date.now() - this.brand.at < BRAND_TTL_MS) return this.brand.name;
    try {
      const res = await fetch(`${this.config.marketplaceApiUrl}/site`, {
        signal: AbortSignal.timeout(BRAND_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { brand?: { name?: string } };
      this.brand = { name: body.brand?.name ?? null, at: Date.now() };
    } catch {
      // Không lấy được thì thử lại sau một phút, không làm chậm từng mail
      this.brand = { ...this.brand, at: Date.now() - BRAND_TTL_MS + 60_000 };
    }
    return this.brand.name;
  }
}
