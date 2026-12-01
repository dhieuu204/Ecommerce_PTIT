import { IconLoader2, IconPlus, IconRestore, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useFieldArray, useForm, type Control, type UseFormRegister } from 'react-hook-form';
import { toast } from 'sonner';
import { LoadError } from '@/components/console/empty-state';
import { FormField, inputClass, SectionCard } from '@/components/console/form-field';
import { ImageUpload } from '@/components/console/image-upload';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { SITE_KEY, type SiteContents } from '@/hooks/use-site';
import { API, api } from '@/lib/api';
import { showApiError } from '@/lib/form';
import { contrastWithWhite, isHexColor, MIN_CONTRAST, themeVariables } from '@/lib/theme';
import { cn } from '@/lib/utils';

const PATH = `${API.market}/admin/site`;
const CUSTOM_KEY = ['admin', 'site', 'customized'] as const;
type SiteKey = keyof SiteContents;

const LINK = /^(\/(?!\/)[^\s\\]*|https:\/\/[^\s\\]+)$/;

/** Lưu một mục và cập nhật ngay cả web đang mở */
function useSaveSite(key: SiteKey) {
  const qc = useQueryClient();
  const done = (site: SiteContents, message: string) => {
    qc.setQueryData(SITE_KEY, site);
    void qc.invalidateQueries({ queryKey: CUSTOM_KEY });
    toast.success(message);
  };
  return {
    save: async (body: object) =>
      done(await api<SiteContents>(`${PATH}/${key}`, { method: 'PUT', body }), 'Đã lưu.'),
    reset: async () => {
      const site = await api<SiteContents>(`${PATH}/${key}`, { method: 'DELETE' });
      done(site, 'Đã về mặc định.');
      return site;
    },
  };
}

/** Quản trị › Thông tin sàn (ADM-06, bộ quyền SYSTEM): tên, logo, màu, liên hệ, chân trang */
export function SiteInfoPage() {
  const site = useQuery({
    queryKey: [...SITE_KEY, 'admin'],
    queryFn: () => api<SiteContents>(`${API.market}/site`),
    // Đang sửa form thì không tự tải lại đè mất
    staleTime: Infinity,
    gcTime: 0,
  });
  const customized = useQuery({
    queryKey: CUSTOM_KEY,
    queryFn: () => api<SiteKey[]>(`${PATH}/customized`),
  });
  const isCustom = (key: SiteKey) => customized.data?.includes(key) ?? false;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        crumbs={[{ label: 'Nội dung sàn' }, { label: 'Thông tin sàn' }]}
        title="Thông tin sàn"
        description="Lưu xong là cả sàn đổi theo; người đang mở web thấy sau vài phút hoặc khi tải lại."
      />
      {site.isPending ? (
        <div className="space-y-5">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : site.isError ? (
        <div className="rounded-2xl bg-card">
          <LoadError message={site.error.message} onRetry={() => void site.refetch()} />
        </div>
      ) : (
        <div className="space-y-5">
          <BrandCard initial={site.data.brand} custom={isCustom('brand')} />
          <ThemeCard initial={site.data.theme} custom={isCustom('theme')} />
          <ContactCard initial={site.data.contact} custom={isCustom('contact')} />
          <FooterCard initial={site.data.footer} custom={isCustom('footer')} />
        </div>
      )}
    </div>
  );
}

function Actions({
  busy,
  custom,
  onReset,
}: {
  busy: boolean;
  custom: boolean;
  onReset: () => void;
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <Button type="submit" className="h-10 min-w-24 rounded-lg" disabled={busy}>
        {busy && <IconLoader2 className="animate-spin" />} Lưu
      </Button>
      {custom && (
        <Button
          type="button"
          variant="ghost"
          className="h-10 rounded-lg text-ink/70"
          disabled={busy}
          onClick={onReset}
        >
          <IconRestore /> Về mặc định
        </Button>
      )}
    </div>
  );
}

/** Lưu / về mặc định có báo lỗi; trả cờ đang chạy */
function useRun() {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function BrandCard({ initial, custom }: { initial: SiteContents['brand']; custom: boolean }) {
  const { save, reset } = useSaveSite('brand');
  const { busy, run } = useRun();
  const [name, setName] = useState(initial.name);
  const [logoUrl, setLogoUrl] = useState(initial.logoUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const length = name.trim().length;
  const error =
    length < 2 || length > 30
      ? 'Tên sàn từ 2 đến 30 ký tự.'
      : /[<>"]/.test(name)
        ? 'Tên sàn không được có ký tự < > ".'
        : undefined;

  return (
    <SectionCard
      title="Tên sàn và logo"
      description="Hiện ở đầu trang, chân trang, tiêu đề tab, tên người gửi email và trợ lý AI."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!error) void run(() => save({ name, logoUrl: logoUrl || null }));
        }}
      >
        <div className="grid gap-5 md:grid-cols-2">
          <FormField label="Tên sàn" htmlFor="s-name" required error={error}>
            <Input
              id="s-name"
              value={name}
              maxLength={30}
              aria-invalid={!!error}
              className={inputClass}
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>
          <FormField
            label="Logo"
            hint="Ảnh ngang nền trong suốt. Đầu trang nền màu chủ đạo, chân trang nền sáng."
          >
            <ImageUpload
              value={logoUrl}
              onChange={setLogoUrl}
              onBusy={setUploading}
              aspect="h-24"
              fit="contain"
              removable
            />
          </FormField>
        </div>
        <Actions
          busy={busy || uploading}
          custom={custom}
          onReset={() =>
            void run(async () => {
              const { brand } = await reset();
              setName(brand.name);
              setLogoUrl(brand.logoUrl ?? '');
            })
          }
        />
      </form>
    </SectionCard>
  );
}

const PRESETS = [
  '#ee4d2d',
  '#d0011b',
  '#c2185b',
  '#7c3aed',
  '#1d4ed8',
  '#0f766e',
  '#15803d',
  '#374151',
];

function ThemeCard({ initial, custom }: { initial: SiteContents['theme']; custom: boolean }) {
  const { save, reset } = useSaveSite('theme');
  const { busy, run } = useRun();
  const [color, setColor] = useState(initial.primary);
  const valid = isHexColor(color);
  const readable = valid && contrastWithWhite(color) >= MIN_CONTRAST;
  const error = !valid
    ? 'Màu có dạng #rrggbb, ví dụ #ee4d2d.'
    : !readable
      ? 'Màu quá nhạt, chữ trắng trên nút sẽ khó đọc.'
      : undefined;

  return (
    <SectionCard title="Màu chủ đạo" description="Nút mua, giá, đầu trang, chữ nhấn.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!error) void run(() => save({ primary: color }));
        }}
      >
        <div className="grid gap-5 md:grid-cols-2">
          <FormField label="Màu" htmlFor="s-color" error={error}>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Chọn màu"
                value={valid ? color : '#ee4d2d'}
                onChange={(e) => setColor(e.target.value)}
                className="size-10 shrink-0 cursor-pointer rounded-lg border border-input bg-white p-1"
              />
              <Input
                id="s-color"
                value={color}
                maxLength={7}
                aria-invalid={!!error}
                className={cn(inputClass, 'font-mono')}
                onChange={(e) => setColor(e.target.value.trim())}
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`Màu ${p}`}
                  aria-pressed={color.toLowerCase() === p}
                  onClick={() => setColor(p)}
                  style={{ backgroundColor: p }}
                  className={cn(
                    'size-8 rounded-full ring-offset-2 transition',
                    color.toLowerCase() === p && 'ring-2 ring-ink/50',
                  )}
                />
              ))}
            </div>
          </FormField>
          {/* Xem trước: đè biến màu chỉ trong khung này */}
          <div
            style={(valid ? themeVariables(color) : {}) as React.CSSProperties}
            className="overflow-hidden rounded-xl border border-ink/10"
            aria-label="Xem trước màu"
          >
            <div className="bg-gradient-to-b from-header-from to-header-to px-4 py-3 text-sm font-bold text-white">
              Đầu trang
            </div>
            <div className="space-y-3 bg-card p-4">
              <div className="text-lg font-bold text-navy">12.990.000đ</div>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex h-9 items-center rounded-lg bg-navy px-4 text-sm font-semibold text-white">
                  Mua ngay
                </span>
                <span className="inline-flex h-9 items-center rounded-lg border border-navy bg-champagne-50 px-4 text-sm font-semibold text-navy">
                  Thêm vào giỏ
                </span>
              </div>
            </div>
          </div>
        </div>
        <Actions
          busy={busy}
          custom={custom}
          onReset={() =>
            void run(async () => {
              setColor((await reset()).theme.primary);
            })
          }
        />
      </form>
    </SectionCard>
  );
}

interface ContactForm {
  hotline: string;
  email: string;
  address: string;
  hours: string;
  socials: Array<{ label: string; url: string }>;
}

const toContactForm = (c: SiteContents['contact']): ContactForm => ({
  hotline: c.hotline ?? '',
  email: c.email ?? '',
  address: c.address ?? '',
  hours: c.hours ?? '',
  socials: c.socials,
});

function ContactCard({ initial, custom }: { initial: SiteContents['contact']; custom: boolean }) {
  const { save, reset } = useSaveSite('contact');
  const { busy, run } = useRun();
  const form = useForm<ContactForm>({ mode: 'onTouched', defaultValues: toContactForm(initial) });
  const { register, control, handleSubmit, setError, formState } = form;
  const { errors, isSubmitting } = formState;
  const socials = useFieldArray({ control, name: 'socials' });

  const submit = handleSubmit(async (f) => {
    try {
      await save(f);
    } catch (e) {
      showApiError(e, setError);
    }
  });

  return (
    <SectionCard
      title="Liên hệ"
      description="Hiện ở chân trang và khi tài khoản bị khóa. Mục để trống thì không hiện."
    >
      <form onSubmit={(e) => void submit(e)} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Hotline" htmlFor="c-hotline" error={errors.hotline?.message}>
            <Input
              id="c-hotline"
              maxLength={20}
              className={inputClass}
              aria-invalid={!!errors.hotline}
              {...register('hotline', {
                validate: (v) =>
                  !v.trim() ||
                  /^[0-9+().\s-]{6,20}$/.test(v.trim()) ||
                  'Hotline chỉ gồm số, dấu cách, dấu +.',
              })}
            />
          </FormField>
          <FormField label="Email" htmlFor="c-email" error={errors.email?.message}>
            <Input
              id="c-email"
              type="email"
              maxLength={254}
              className={inputClass}
              aria-invalid={!!errors.email}
              {...register('email', {
                validate: (v) =>
                  !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) || 'Email không hợp lệ.',
              })}
            />
          </FormField>
          <FormField label="Giờ làm việc" htmlFor="c-hours" error={errors.hours?.message}>
            <Input
              id="c-hours"
              maxLength={100}
              placeholder="Ví dụ: 8:00–21:00 mỗi ngày"
              className={inputClass}
              {...register('hours')}
            />
          </FormField>
          <FormField label="Địa chỉ" htmlFor="c-address" error={errors.address?.message}>
            <Input id="c-address" maxLength={200} className={inputClass} {...register('address')} />
          </FormField>
        </div>
        <div className="mt-5">
          <div className="mb-2 text-sm font-medium text-ink">Mạng xã hội</div>
          <div className="space-y-2">
            {socials.fields.map((f, i) => (
              <div key={f.id} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
                <Input
                  aria-label="Tên mạng xã hội"
                  placeholder="Facebook"
                  maxLength={30}
                  aria-invalid={!!errors.socials?.[i]?.label}
                  className={cn(inputClass, 'sm:w-44')}
                  {...register(`socials.${i}.label`, { validate: (v) => !!v.trim() })}
                />
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label="Link mạng xã hội"
                    placeholder="https://facebook.com/ten-trang"
                    maxLength={300}
                    aria-invalid={!!errors.socials?.[i]?.url}
                    className={inputClass}
                    {...register(`socials.${i}.url`, {
                      validate: (v) =>
                        /^https:\/\/[^\s\\]+$/.test(v.trim()) || 'Link phải bắt đầu bằng https://.',
                    })}
                  />
                  {errors.socials?.[i]?.url?.message && (
                    <p className="mt-1 text-xs text-destructive">{errors.socials[i].url.message}</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Bỏ mạng xã hội"
                  onClick={() => socials.remove(i)}
                >
                  <IconTrash />
                </Button>
              </div>
            ))}
          </div>
          {socials.fields.length < 6 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 rounded-lg"
              onClick={() => socials.append({ label: '', url: '' })}
            >
              <IconPlus /> Thêm mạng xã hội
            </Button>
          )}
        </div>
        <Actions
          busy={busy || isSubmitting}
          custom={custom}
          onReset={() =>
            void run(async () => {
              form.reset(toContactForm((await reset()).contact));
            })
          }
        />
      </form>
    </SectionCard>
  );
}

type FooterForm = SiteContents['footer'];

function FooterCard({ initial, custom }: { initial: FooterForm; custom: boolean }) {
  const { save, reset } = useSaveSite('footer');
  const { busy, run } = useRun();
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset: fill,
    formState,
  } = useForm<FooterForm>({
    mode: 'onTouched',
    defaultValues: initial,
  });
  const columns = useFieldArray({ control, name: 'columns' });
  const pages = useQuery({
    queryKey: ['content-pages'],
    queryFn: () => api<Array<{ slug: string; title: string }>>(`${API.market}/pages`),
  });

  const submit = handleSubmit(async (f) => {
    try {
      await save(f);
    } catch (e) {
      showApiError(e, setError);
    }
  });

  return (
    <SectionCard
      title="Chân trang"
      description="Tối đa 5 cột, mỗi cột 10 link. Link là trang trong sàn hoặc trang ngoài https://."
    >
      <form onSubmit={(e) => void submit(e)} noValidate>
        {/* Gợi ý đường dẫn: các trang nội dung và trang hay dùng */}
        <datalist id="footer-links">
          {pages.data?.map((p) => (
            <option key={p.slug} value={`/trang/${p.slug}`}>
              {p.title}
            </option>
          ))}
          <option value="/gian-hang">Tất cả gian hàng</option>
          <option value="/tai-khoan/don-mua">Đơn mua</option>
          <option value="/tai-khoan/shop">Đăng ký mở shop</option>
          <option value="/kenh-nguoi-ban">Kênh người bán</option>
        </datalist>
        <div className="grid gap-4 md:grid-cols-2">
          {columns.fields.map((c, i) => (
            <div key={c.id} className="rounded-xl border border-ink/10 p-3.5">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Tên cột ${i + 1}`}
                  placeholder="Tên cột"
                  maxLength={40}
                  aria-invalid={!!formState.errors.columns?.[i]?.title}
                  className={cn(inputClass, 'font-semibold')}
                  {...register(`columns.${i}.title`, { validate: (v) => !!v.trim() })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Bỏ cột ${i + 1}`}
                  onClick={() => columns.remove(i)}
                >
                  <IconTrash />
                </Button>
              </div>
              <FooterItems
                control={control}
                register={register}
                column={i}
                errors={formState.errors.columns?.[i]?.items}
              />
            </div>
          ))}
        </div>
        {columns.fields.length < 5 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 rounded-lg"
            onClick={() => columns.append({ title: '', items: [{ label: '', link: '' }] })}
          >
            <IconPlus /> Thêm cột
          </Button>
        )}
        <Actions
          busy={busy || formState.isSubmitting}
          custom={custom}
          onReset={() =>
            void run(async () => {
              fill((await reset()).footer);
            })
          }
        />
      </form>
    </SectionCard>
  );
}

function FooterItems({
  control,
  register,
  column,
  errors,
}: {
  control: Control<FooterForm>;
  register: UseFormRegister<FooterForm>;
  column: number;
  errors: unknown;
}) {
  const items = useFieldArray({ control, name: `columns.${column}.items` });
  const bad = errors as
    Array<{ label?: unknown; link?: { message?: string } } | undefined> | undefined;
  return (
    <div className="mt-3 space-y-2">
      {items.fields.map((f, j) => (
        <div key={f.id} className="flex items-start gap-2">
          <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-2">
            <Input
              aria-label="Chữ của link"
              placeholder="Chữ hiện"
              maxLength={60}
              aria-invalid={!!bad?.[j]?.label}
              className={cn(inputClass, 'h-9 text-sm')}
              {...register(`columns.${column}.items.${j}.label`, { validate: (v) => !!v.trim() })}
            />
            <Input
              aria-label="Link"
              placeholder="/trang/gioi-thieu"
              list="footer-links"
              maxLength={300}
              aria-invalid={!!bad?.[j]?.link}
              className={cn(inputClass, 'h-9 font-mono text-xs')}
              {...register(`columns.${column}.items.${j}.link`, {
                validate: (v) => LINK.test(v.trim()) || 'Link bắt đầu bằng / hoặc https://.',
              })}
            />
            {bad?.[j]?.link?.message && (
              <p className="text-xs text-destructive sm:col-span-2">{bad[j].link.message}</p>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Bỏ link"
            onClick={() => items.remove(j)}
          >
            <IconTrash />
          </Button>
        </div>
      ))}
      {items.fields.length < 10 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="rounded-lg text-navy"
          onClick={() => items.append({ label: '', link: '' })}
        >
          <IconPlus /> Thêm link
        </Button>
      )}
    </div>
  );
}
