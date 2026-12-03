import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FormField } from '@/components/console/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { SITE_KEY, useSite, type SiteContents } from '@/hooks/use-site';
import { API, api, ApiError } from '@/lib/api';

const PATH = `${API.market}/admin/site/assistant`;
const lines = (text: string) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Tên trợ lý AI và câu hỏi gợi ý (HC-01, HC-02): admin đặt, khung trợ lý và lời dặn cho mô hình dùng theo.
 * Mỗi dòng một câu, tối đa 6 câu mỗi loại.
 */
export function AssistantSettingsCard({ className }: { className?: string }) {
  const qc = useQueryClient();
  const current = useSite().assistant;
  const [name, setName] = useState(current.name);
  const [samples, setSamples] = useState(current.samples.join('\n'));
  const [productSamples, setProductSamples] = useState(current.productSamples.join('\n'));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // Thông tin sàn tải xong sau khi mở trang thì điền lại
  useEffect(() => {
    setName(current.name);
    setSamples(current.samples.join('\n'));
    setProductSamples(current.productSamples.join('\n'));
  }, [current]);

  const done = (site: SiteContents, message: string) => {
    qc.setQueryData(SITE_KEY, site);
    setErrors({});
    toast.success(message);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else toast.error(e instanceof Error ? e.message : 'Chưa lưu được, bạn thử lại.');
    } finally {
      setBusy(false);
    }
  };
  // Lỗi của từng câu trả về theo ô "samples.2"; gộp lại thành lỗi của cả ô
  const fieldError = (key: string) =>
    errors[key] ?? Object.entries(errors).find(([k]) => k.startsWith(`${key}.`))?.[1];

  return (
    <section
      className={`rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)] ${className ?? ''}`}
    >
      <h2 className="border-b px-5 py-3.5 font-semibold text-charcoal">Tên và câu hỏi gợi ý</h2>
      <form
        className="grid gap-4 px-5 py-5 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () =>
            done(
              await api<SiteContents>(PATH, {
                method: 'PUT',
                body: { name, samples: lines(samples), productSamples: lines(productSamples) },
              }),
              'Đã lưu.',
            ),
          );
        }}
      >
        <FormField
          label="Tên trợ lý"
          htmlFor="as-name"
          required
          error={errors.name}
          className="md:col-span-2"
        >
          <Input
            id="as-name"
            value={name}
            maxLength={30}
            onChange={(e) => setName(e.target.value)}
            className="max-w-sm"
          />
        </FormField>
        <FormField
          label="Câu gợi ý khi mở trợ lý"
          htmlFor="as-samples"
          hint="Mỗi dòng một câu, tối đa 6 câu."
          error={fieldError('samples')}
        >
          <Textarea
            id="as-samples"
            rows={6}
            value={samples}
            onChange={(e) => setSamples(e.target.value)}
          />
        </FormField>
        <FormField
          label="Câu gợi ý ở trang sản phẩm"
          htmlFor="as-product-samples"
          hint="Trợ lý hiểu “máy này” là sản phẩm đang xem."
          error={fieldError('productSamples')}
        >
          <Textarea
            id="as-product-samples"
            rows={6}
            value={productSamples}
            onChange={(e) => setProductSamples(e.target.value)}
          />
        </FormField>
        <div className="flex gap-2 md:col-span-2">
          <Button type="submit" disabled={busy} className="rounded-lg px-6">
            Lưu
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            className="rounded-lg"
            onClick={() =>
              void run(async () =>
                done(await api<SiteContents>(PATH, { method: 'DELETE' }), 'Đã về mặc định.'),
              )
            }
          >
            Về mặc định
          </Button>
        </div>
      </form>
    </section>
  );
}
