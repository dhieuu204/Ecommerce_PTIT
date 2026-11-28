import { IconLoader2, IconShoppingCartPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useAddToCart } from '@/hooks/use-cart';
import { API, api } from '@/lib/api';
import { toastCartError } from '@/lib/cart-errors';
import type { ProductDetail } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  findVariant,
  group1Choices,
  group2Choices,
  initialSelection,
  pickGroup1,
  type OptionChoice,
  type Selection,
} from '@/lib/variants';

function Chips({
  label,
  choices,
  value,
  onPick,
}: {
  label: string;
  choices: OptionChoice[];
  value: string | null;
  onPick: (v: string) => void;
}) {
  return (
    <div>
      <div className="text-[11px] text-ink/55">{label}</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {choices.map((c) => (
          <button
            key={c.value}
            type="button"
            disabled={c.disabled}
            onClick={() => onPick(c.value)}
            aria-pressed={value === c.value}
            className={cn(
              'rounded-lg border px-2 py-0.5 text-xs transition',
              value === c.value
                ? 'border-navy bg-champagne-50 font-semibold text-navy'
                : 'border-ink/15 bg-white text-ink/80 hover:border-navy/50',
              c.disabled && 'cursor-not-allowed opacity-40 line-through',
            )}
          >
            {c.value}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Nút "Thêm vào giỏ" trên thẻ sản phẩm trong khung trợ lý (AI-01): khách tự bấm, trợ lý không tự thêm. Sản phẩm
 * một phân loại thì thêm luôn; nhiều phân loại thì chọn ngay trong thẻ, theo đúng quy tắc của trang sản phẩm.
 */
export function AssistantAddToCart({ productId, name }: { productId: string; name: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<Selection | null>(null);
  const autoAdded = useRef(false);
  const mutation = useAddToCart();
  const product = useQuery({
    queryKey: ['product', productId],
    queryFn: () => api<ProductDetail>(`${API.market}/products/${productId}`),
    enabled: open,
  });
  const variants = product.data?.variants ?? [];

  const add = (variantId: string) =>
    mutation.mutate(
      { variantId, quantity: 1 },
      {
        onSuccess: () => {
          setOpen(false);
          toast.success('Đã thêm vào giỏ', {
            description: name,
            action: { label: 'Xem giỏ', onClick: () => navigate('/gio-hang') },
          });
        },
        onError: toastCartError,
      },
    );

  // Tải xong chi tiết: một phân loại thì thêm luôn, nhiều phân loại thì chọn sẵn lựa chọn còn hàng
  useEffect(() => {
    if (!open || !product.data) return;
    if (variants.length === 1 && !autoAdded.current) {
      autoAdded.current = true;
      add(variants[0]!.id);
    } else if (!sel) {
      setSel(initialSelection(variants));
    }
  }, [open, product.data]);

  if (product.isError && open) {
    return <p className="mt-2 text-xs text-red-600">{product.error.message}</p>;
  }

  if (!open || !product.data || variants.length <= 1) {
    return (
      <button
        type="button"
        disabled={mutation.isPending || (open && product.isFetching)}
        onClick={() => {
          autoAdded.current = false;
          setOpen(true);
        }}
        className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-navy/40 px-3 text-xs font-semibold text-navy transition hover:bg-champagne-50 disabled:opacity-60"
      >
        {mutation.isPending || (open && product.isFetching) ? (
          <IconLoader2 className="size-4 animate-spin" />
        ) : (
          <IconShoppingCartPlus className="size-4" />
        )}
        Thêm vào giỏ
      </button>
    );
  }

  const d = product.data;
  const current = sel ?? initialSelection(variants);
  const chosen = findVariant(variants, current);
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-page p-2.5">
      {d.option1Name && (
        <Chips
          label={d.option1Name}
          choices={group1Choices(variants)}
          value={current.o1}
          onPick={(v) => setSel(pickGroup1(variants, current, v))}
        />
      )}
      {d.option2Name && (
        <Chips
          label={d.option2Name}
          choices={group2Choices(variants, current)}
          value={current.o2}
          onPick={(v) => setSel({ ...current, o2: v })}
        />
      )}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-sm font-bold text-navy tabular-nums">
          {chosen ? formatMoney(chosen.price) : '—'}
        </span>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-8 rounded-lg px-2.5 text-xs text-ink/60 hover:text-ink"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!chosen || chosen.available <= 0 || mutation.isPending}
            onClick={() => chosen && add(chosen.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy px-3 text-xs font-semibold text-white transition hover:bg-navy-900 disabled:opacity-50"
          >
            {mutation.isPending && <IconLoader2 className="size-4 animate-spin" />}
            {chosen && chosen.available <= 0 ? 'Hết hàng' : 'Thêm vào giỏ'}
          </button>
        </div>
      </div>
    </div>
  );
}
