import { IconClock, IconMail, IconMapPin, IconPhone } from '@tabler/icons-react';
import { Link } from 'react-router';
import { BrandLogo } from '@/components/brand-logo';
import { useSite, type SiteContents } from '@/hooks/use-site';

const itemClass = 'text-[13px] text-ink/55';

/** Link chân trang admin đặt: trang trong sàn hoặc trang ngoài (https) */
function FooterLink({ link, label }: { link: string; label: string }) {
  const className = `${itemClass} transition hover:text-navy`;
  return link.startsWith('/') ? (
    <Link to={link} className={className}>
      {label}
    </Link>
  ) : (
    <a href={link} target="_blank" rel="noreferrer noopener" className={className}>
      {label}
    </a>
  );
}

/** Các dòng liên hệ admin đã điền (ADM-06); mục nào chưa điền thì không hiện */
function contactRows(c: SiteContents['contact']) {
  return [
    c.hotline && {
      icon: IconPhone,
      text: c.hotline,
      href: `tel:${c.hotline.replace(/[^0-9+]/g, '')}`,
    },
    c.email && { icon: IconMail, text: c.email, href: `mailto:${c.email}` },
    c.hours && { icon: IconClock, text: c.hours, href: null },
    c.address && { icon: IconMapPin, text: c.address, href: null },
  ].filter((r) => !!r);
}

/** Cột Liên hệ của sàn, đứng sau các cột link */
function ContactColumn({ contact: c }: { contact: SiteContents['contact'] }) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold text-charcoal">Liên hệ</h3>
      <ul className="space-y-2">
        {contactRows(c).map(({ icon: Icon, text, href }) => (
          <li key={text} className={`flex items-start gap-2 ${itemClass}`}>
            <Icon className="mt-0.5 size-4 shrink-0" />
            {href ? (
              <a href={href} className="break-all transition hover:text-navy">
                {text}
              </a>
            ) : (
              text
            )}
          </li>
        ))}
        {c.socials.length > 0 && (
          <li className="flex flex-wrap gap-x-4 gap-y-1">
            {c.socials.map((s) => (
              <FooterLink key={s.url} link={s.url} label={s.label} />
            ))}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Số cột (cột logo + các cột link + cột liên hệ); Tailwind cần tên lớp viết sẵn */
const GRID: Record<number, string> = {
  1: '',
  2: 'lg:grid-cols-[1.3fr_1fr]',
  3: 'lg:grid-cols-[1.3fr_1fr_1fr]',
  4: 'lg:grid-cols-[1.3fr_1fr_1fr_1fr]',
  5: 'lg:grid-cols-[1.3fr_1fr_1fr_1fr_1.4fr]',
  6: 'lg:grid-cols-[1.2fr_1fr_1fr_1fr_1fr_1.4fr]',
  7: 'lg:grid-cols-[1.2fr_1fr_1fr_1fr_1fr_1fr_1.4fr]',
};

/** Ô logo đối tác thanh toán / vận chuyển trên nền trắng */
function ServiceBadge({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <span
      title={title}
      className="flex h-9 items-center justify-center rounded-lg bg-card px-2.5 shadow-[0_1px_2px_rgba(15,26,61,0.06)]"
    >
      {children}
    </span>
  );
}

/**
 * Footer khu mua hàng (thiết kế 13-footer): cột trái logo và logo thật các đối tác thanh toán, vận chuyển; các cột
 * link do admin đặt (ADM-06); cột Liên hệ cuối; dòng bản quyền. Không đặt câu giới thiệu chung chung hay ghi chú
 * "đồ án / môi trường thử" ở đây (chủ đồ án chốt 02/11/2026); nhãn môi trường thử nằm đúng chỗ thanh toán, vận đơn.
 */
export function SiteFooter() {
  const { brand, footer, contact } = useSite();
  const hasContact = contactRows(contact).length > 0 || contact.socials.length > 0;
  const columns = 1 + footer.columns.length + (hasContact ? 1 : 0);
  return (
    <footer className="mt-14 border-t border-black/[0.06]">
      <div
        className={`mx-auto grid max-w-7xl gap-x-8 gap-y-8 px-4 pt-10 pb-6 sm:grid-cols-2 ${GRID[columns] ?? ''}`}
      >
        <div>
          <BrandLogo tone="dark" />
          {/* Logo đối tác (public/partners): VNPay, GHN là logo chính thức; COD là icon của SVG Repo (CC0, svgrepo.com/svg/425138) */}
          <h3 className="mt-6 mb-3 text-sm font-semibold text-charcoal">Thanh toán & vận chuyển</h3>
          <div className="flex flex-wrap gap-2">
            <ServiceBadge title="Thanh toán qua VNPay">
              <img src="/partners/vnpay.svg" alt="VNPay" className="h-5 w-auto" />
            </ServiceBadge>
            <ServiceBadge title="Thanh toán khi nhận hàng (COD)">
              <img
                src="/partners/cod.svg"
                alt="Thanh toán khi nhận hàng (COD)"
                className="h-7 w-auto"
              />
            </ServiceBadge>
            <ServiceBadge title="Giao Hàng Nhanh (GHN)">
              <img src="/partners/ghn.webp" alt="Giao Hàng Nhanh" className="h-5 w-auto" />
            </ServiceBadge>
          </div>
        </div>
        {footer.columns.map((col, i) => (
          <div key={i}>
            <h3 className="mb-3 text-sm font-semibold text-charcoal">{col.title}</h3>
            <ul className="space-y-2">
              {col.items.map((item, j) => (
                <li key={j}>
                  <FooterLink link={item.link} label={item.label} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        {hasContact && <ContactColumn contact={contact} />}
      </div>

      <p className="mx-auto max-w-7xl px-4 pb-6 text-center text-xs text-ink/45">
        © {new Date().getFullYear()} {brand.name}
      </p>
    </footer>
  );
}
