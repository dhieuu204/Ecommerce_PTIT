import { IconBold, IconHeading, IconLink, IconList, IconListNumbers } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { RichText } from '@/components/rich-text';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { usePolicyValues } from '@/hooks/use-policy-values';
import { RICH_TEXT_VARIABLES, unknownVariables, type RichTextVariable } from '@/lib/rich-text';
import { cn } from '@/lib/utils';

const VARIABLES = Object.entries(RICH_TEXT_VARIABLES) as Array<[RichTextVariable, string]>;

/**
 * Ô soạn chữ định dạng đơn giản: nút chèn định dạng, chèn con số lấy từ cấu hình, xem trước đúng như trên trang.
 */
export function RichTextEditor({
  id,
  value,
  onChange,
  maxLength,
  rows = 14,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (text: string) => void;
  maxLength: number;
  rows?: number;
  invalid?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const values = usePolicyValues();
  const unknown = unknownVariables(value);

  /** Thay đoạn đang bôi đen bằng `make(đoạn)`, giữ vùng chọn để gõ tiếp */
  function replace(make: (selected: string) => string) {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: from, selectionEnd: to } = el;
    const inserted = make(value.slice(from, to));
    onChange((value.slice(0, from) + inserted + value.slice(to)).slice(0, maxLength));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(from, from + inserted.length);
    });
  }

  /** Thêm ký hiệu vào đầu mỗi dòng đang chọn */
  function prefixLines(prefix: (i: number) => string) {
    const el = ref.current;
    if (!el) return;
    const from = value.lastIndexOf('\n', el.selectionStart - 1) + 1;
    el.setSelectionRange(from, Math.max(el.selectionEnd, from));
    replace((s) =>
      s
        .split('\n')
        .map((line, i) => prefix(i) + line)
        .join('\n'),
    );
  }

  const tools = [
    { icon: IconHeading, label: 'Tiêu đề', run: () => prefixLines(() => '## ') },
    { icon: IconBold, label: 'Chữ đậm', run: () => replace((s) => `**${s || 'chữ đậm'}**`) },
    { icon: IconList, label: 'Danh sách', run: () => prefixLines(() => '- ') },
    { icon: IconListNumbers, label: 'Danh sách số', run: () => prefixLines((i) => `${i + 1}. `) },
    { icon: IconLink, label: 'Link', run: () => replace((s) => `[${s || 'chữ'}](/gian-hang)`) },
  ];

  return (
    <div
      className={cn('rounded-lg border bg-white', invalid ? 'border-destructive' : 'border-input')}
    >
      <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5">
        {tools.map(({ icon: Icon, label, run }) => (
          <Button
            key={label}
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-lg"
            title={label}
            aria-label={label}
            disabled={preview}
            onClick={run}
          >
            <Icon />
          </Button>
        ))}
        <select
          aria-label="Chèn con số từ cấu hình"
          className="h-8 max-w-52 rounded-lg border border-input bg-white px-2 text-xs disabled:opacity-50"
          value=""
          disabled={preview}
          onChange={(e) => {
            const key = e.target.value;
            if (key) replace(() => `{{${key}}}`);
          }}
        >
          <option value="">Chèn con số…</option>
          {VARIABLES.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
              {values[key] ? ` (${values[key]})` : ''}
            </option>
          ))}
        </select>
        <div className="ml-auto flex rounded-lg bg-ivory p-0.5 text-xs">
          {[false, true].map((p) => (
            <button
              key={String(p)}
              type="button"
              aria-pressed={preview === p}
              onClick={() => setPreview(p)}
              className={cn(
                'rounded-md px-2.5 py-1 transition',
                preview === p ? 'bg-white font-medium text-navy shadow-sm' : 'text-ink/60',
              )}
            >
              {p ? 'Xem trước' : 'Soạn'}
            </button>
          ))}
        </div>
      </div>
      {preview ? (
        <div className="min-h-40 px-4 py-3" style={{ minHeight: `${rows * 1.5}rem` }}>
          {value.trim() ? (
            <RichText text={value} />
          ) : (
            <p className="text-sm text-muted-foreground">Chưa có nội dung.</p>
          )}
        </div>
      ) : (
        <Textarea
          ref={ref}
          id={id}
          value={value}
          rows={rows}
          maxLength={maxLength}
          aria-invalid={invalid}
          onChange={(e) => onChange(e.target.value)}
          className="field-sizing-fixed rounded-t-none border-0 font-mono text-sm shadow-none focus-visible:ring-0"
        />
      )}
      <div className="flex justify-between gap-3 border-t px-3 py-1.5 text-xs text-muted-foreground">
        <span className={unknown.length ? 'text-destructive' : undefined}>
          {unknown.length
            ? `Không có con số tên: ${unknown.join(', ')}`
            : '## tiêu đề · - danh sách · **đậm** · [chữ](link)'}
        </span>
        <span className="shrink-0 tabular-nums">
          {value.length.toLocaleString('vi-VN')}/{maxLength.toLocaleString('vi-VN')}
        </span>
      </div>
    </div>
  );
}
