/**
 * Khung chung cho mọi email của sàn: đầu thư tên sàn, lời chào, nội dung, ô mã 6 số, nút mở trang, chữ ký và chân
 * thư có liên hệ của sàn. Màu viết thẳng vì trình đọc email không đọc được class Tailwind; dùng bảng và style trên
 * từng thẻ để hiện đúng ở Gmail, Outlook.
 */

/** Màu thương hiệu (cam chính), chữ đậm, chữ phụ, nền trang */
const BRAND = '#EE4D2D';
const INK = '#1F2937';
const MUTED = '#6B7280';
const PAGE = '#F5F5F7';

/** Thông tin sàn admin đặt ở Quản trị › Thông tin sàn (ADM-06), dùng cho đầu và chân thư */
export interface MailSite {
  name: string;
  hotline: string | null;
  email: string | null;
}

export interface MailBody {
  /** Tiêu đề lớn trong thư */
  title: string;
  /** Tên người nhận cho lời chào; trống thì chào chung */
  name?: string | null;
  /** Các đoạn trước ô mã */
  lines: string[];
  /** Mã 6 số, hiện trong ô lớn */
  code?: string;
  /** Các đoạn sau ô mã hoặc sau nội dung */
  after?: string[];
  button?: { label: string; url: string };
  /** Dòng chữ nhỏ cuối thư: vì sao nhận được thư, cách tắt */
  note?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const para = (s: string) =>
  `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${INK}">${esc(s)}</p>`;

function contactLine(site: MailSite): string | null {
  const parts = [
    site.hotline && `gọi ${site.hotline}`,
    site.email && `gửi email tới ${site.email}`,
  ].filter(Boolean);
  return parts.length ? `Cần hỗ trợ? Bạn ${parts.join(' hoặc ')}.` : null;
}

export function renderMail(body: MailBody, site: MailSite): { text: string; html: string } {
  const greeting = body.name ? `Xin chào ${body.name},` : 'Xin chào,';
  const contact = contactLine(site);
  const after = body.after ?? [];

  const text = [
    greeting,
    ...body.lines,
    body.code ? `Mã của bạn: ${body.code}` : null,
    ...after,
    body.button ? `${body.button.label}: ${body.button.url}` : null,
    `Trân trọng,\nĐội ngũ ${site.name}`,
    ['---', body.note, contact].filter(Boolean).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');

  const code = body.code
    ? `<div style="margin:4px 0 18px;padding:16px;text-align:center;background:#FFF4F1;border:1px dashed ${BRAND};border-radius:8px;font-size:30px;font-weight:700;letter-spacing:8px;color:${INK}">${esc(body.code)}</div>`
    : '';
  const button = body.button
    ? `<p style="margin:8px 0 22px"><a href="${esc(body.button.url)}" style="display:inline-block;background:${BRAND};color:#FFFFFF;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-size:15px">${esc(body.button.label)}</a></p>`
    : '';
  const small = [body.note, contact]
    .filter((s): s is string => !!s)
    .map((s) => `<p style="margin:0 0 6px">${esc(s)}</p>`)
    .join('');

  const html = `<div style="margin:0;padding:24px 12px;background:${PAGE};font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:10px;overflow:hidden">
<tr><td style="padding:18px 28px;border-bottom:3px solid ${BRAND}"><span style="font-size:22px;font-weight:700;color:${BRAND}">${esc(site.name)}</span></td></tr>
<tr><td style="padding:26px 28px 8px">
<h1 style="margin:0 0 18px;font-size:19px;line-height:1.4;color:${INK}">${esc(body.title)}</h1>
${para(greeting)}${body.lines.map(para).join('')}${code}${after.map(para).join('')}${button}
<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:${INK}">Trân trọng,<br>Đội ngũ ${esc(site.name)}</p>
</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid #EEEEEE;font-size:12px;line-height:1.6;color:${MUTED}">${small}</td></tr>
</table>
</div>`;
  return { text, html };
}
