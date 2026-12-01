import { useState } from 'react';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Ảnh đại diện tròn (ACC-06). Chưa có ảnh hoặc ảnh lỗi: chữ cái đầu họ tên trong vòng tròn màu chính.
 */
export function UserAvatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const base = cn(
    'inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy text-sm font-semibold text-white ring-2 ring-champagne/40',
    className,
  );
  if (src && failed !== src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        onError={() => setFailed(src)}
        className={cn(base, 'bg-ivory object-cover')}
      />
    );
  }
  return (
    <span className={base} aria-hidden>
      {initials(name)}
    </span>
  );
}
