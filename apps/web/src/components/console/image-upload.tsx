import { IconCamera, IconLoader2, IconPhoto, IconTrash } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { API, api } from '@/lib/api';
import { showApiError } from '@/lib/form';
import { LIMITS } from '@/lib/limits';
import { IMAGE_TYPES } from '@/lib/product-limits';
import { cn } from '@/lib/utils';

/** Tải một ảnh ở trang admin: ảnh lên ngay khi chọn, trả đường dẫn để lưu kèm form */
export function ImageUpload({
  value,
  onChange,
  aspect,
  fit = 'cover',
  removable = false,
  endpoint = 'banner-image',
  maxMb = LIMITS.bannerMaxMb,
  onBusy,
}: {
  value: string;
  onChange: (url: string) => void;
  /** Lớp tỉ lệ khung xem trước, ví dụ aspect-[23/10] */
  aspect: string;
  fit?: 'cover' | 'contain';
  removable?: boolean;
  /** POST /uploads/{endpoint} */
  endpoint?: 'banner-image' | 'catalog-image' | 'shop-page-image';
  maxMb?: number;
  /** Đang tải: để form khóa nút Lưu */
  onBusy?: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const working = (b: boolean) => {
    setBusy(b);
    onBusy?.(b);
  };

  async function pick(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return setError('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
    if (file.size > maxMb * 1024 * 1024) return setError(`Ảnh tối đa ${maxMb} MB.`);
    setError('');
    working(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { url } = await api<{ url: string }>(`${API.market}/uploads/${endpoint}`, {
        method: 'POST',
        formData,
      });
      onChange(url);
    } catch (e) {
      showApiError(e);
    } finally {
      working(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border border-ink/10 bg-ivory">
        {value ? (
          <img
            src={value}
            alt="Ảnh đã chọn"
            className={cn(
              'w-full',
              aspect,
              fit === 'cover' ? 'object-cover' : 'object-contain p-3',
            )}
          />
        ) : (
          <div className={cn('flex w-full items-center justify-center text-ink/35', aspect)}>
            <IconPhoto className="size-8" />
          </div>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/70">
            <IconLoader2 className="size-6 animate-spin text-navy" />
          </span>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        className="hidden"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-lg"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <IconCamera /> {value ? 'Đổi ảnh' : 'Tải ảnh'}
        </Button>
        {removable && value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-lg text-ink/70"
            disabled={busy}
            onClick={() => onChange('')}
          >
            <IconTrash /> Gỡ ảnh
          </Button>
        )}
        <span className="text-xs text-muted-foreground">JPG, PNG, WebP, tối đa {maxMb} MB</span>
      </div>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
