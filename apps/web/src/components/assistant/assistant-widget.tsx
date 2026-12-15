import {
  IconArrowUp,
  IconLoader2,
  IconMessagePlus,
  IconPlayerStopFilled,
  IconRefresh,
  IconSparkles,
  IconThumbDown,
  IconThumbUp,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { useAssistant, useAssistantOpener, useAssistantStatus } from '@/hooks/use-assistant';
import { useSite } from '@/hooks/use-site';
import type { AssistantMessage } from '@/lib/assistant-types';
import { useIsStaff } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { AssistantContent } from './assistant-content';

/** Trang không hiện trợ lý: đăng nhập, đặt hàng, thanh toán, tin nhắn, Kênh người bán, CTV, quản trị */
const HIDDEN =
  /^\/(dang-nhap|dang-ky|xac-minh-email|quen-mat-khau|dat-hang|thanh-toan|tin-nhan|kenh-nguoi-ban|cong-tac-vien|quan-tri)(\/|$)/;
/** Trang có thanh Mua ngay / Đặt hàng dính đáy trên điện thoại: nâng nút lên */
const STICKY_BAR = /^\/(san-pham\/|gio-hang)/;

/** Trang sản phẩm: /san-pham/<mã> */
const PRODUCT_PAGE = /^\/san-pham\/([0-9a-f-]{36})/i;

const isDesktop = () => window.matchMedia('(min-width: 768px)').matches;

/**
 * Trợ lý AI tư vấn mua hàng (AI-01..04): nút nổi góc phải dưới khu mua hàng; máy tính mở khung bên phải,
 * điện thoại mở toàn màn hình. Câu trả lời hiện dần, sản phẩm hiện thành thẻ (giá thật từ database).
 */
export function AssistantWidget() {
  const { pathname, search } = useLocation();
  const status = useAssistantStatus();
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const a = useAssistant(everOpened);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const maxChars = status.data?.maxQuestionChars ?? 500;

  // Tài khoản quản trị không mua hàng nên không cần trợ lý mua hàng (tài liệu 28)
  const staff = useIsStaff();
  const hidden = HIDDEN.test(pathname) || staff;
  const productId = PRODUCT_PAGE.exec(pathname)?.[1];
  const tucked = useTuckOnScroll();
  // Tên và câu gợi ý do admin đặt ở Quản trị › Trợ lý AI
  const { name, samples, productSamples } = useSite().assistant;

  // Chỗ khác (trang tìm kiếm rỗng…) mở trợ lý kèm câu điền sẵn
  useAssistantOpener((text) => {
    if (text) setDraft(text);
    setOpen(true);
    setEverOpened(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  });
  const available = status.data?.enabled && status.data.configured;

  // Điện thoại: khung toàn màn hình thì khóa cuộn trang phía sau
  useEffect(() => {
    if (!open || isDesktop()) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Esc đóng khung
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Cuộn xuống cuối khi có chữ mới
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [a.chat?.messages.length, a.pending?.text, a.pending?.status, a.asking, open]);

  // Ô nhập tự cao theo nội dung (tối đa 5 dòng)
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft, open]);

  if (hidden || !available) return null;

  const openPanel = () => {
    setOpen(true);
    setEverOpened(true);
    if (isDesktop()) requestAnimationFrame(() => inputRef.current?.focus());
  };
  /** Bấm thẻ sản phẩm / đơn: điện thoại thì đóng khung để thấy trang vừa mở */
  const onOpenLink = () => {
    if (!isDesktop()) setOpen(false);
  };
  const submit = (text = draft) => {
    const q = text.trim();
    if (!q || a.pending || q.length > maxChars) return;
    setDraft('');
    void a.send(q, productId);
  };

  const messages = a.chat?.messages ?? [];
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const full = !!a.chat && a.chat.questionCount >= a.chat.maxQuestions;
  const left = status.data?.questionsLeftToday ?? 0;
  const returnTo = encodeURIComponent(pathname + search);

  return (
    <>
      {/* Nút mở */}
      <button
        type="button"
        onClick={openPanel}
        aria-label={`Mở ${name}`}
        className={cn(
          'fixed right-4 z-40 flex h-12 items-center gap-2 rounded-full bg-navy pr-4 pl-3.5 text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(238,77,45,0.7)] transition hover:bg-navy-900 md:right-6',
          // Thanh mua dính đáy hiện tới hết màn hình lg: nút nằm trên thanh. Không đặt md:bottom-6 chung ở đây, vì ở màn
          // 768–1023px nó đè bottom-24 và kéo nút xuống che nút Mua ngay
          STICKY_BAR.test(pathname) ? 'bottom-24 lg:bottom-6' : 'bottom-5 md:bottom-6',
          // Điện thoại: cuộn xuống thì nút lùi ra mép để không che nội dung, cuộn lên thì hiện lại
          tucked && 'max-md:pointer-events-none max-md:translate-x-24 max-md:opacity-0',
          open && 'pointer-events-none scale-90 opacity-0',
        )}
      >
        <IconSparkles className="size-5" />
        <span className="hidden sm:inline">{name}</span>
      </button>

      {/* Khung trợ lý */}
      <section
        role="dialog"
        aria-label={name}
        aria-hidden={!open}
        inert={!open}
        className={cn(
          'fixed z-50 flex flex-col bg-page transition duration-200 ease-out',
          'inset-0 md:inset-auto md:right-6 md:bottom-6 md:h-[min(680px,calc(100vh-6rem))] md:w-[420px] md:overflow-hidden md:rounded-2xl md:shadow-[0_24px_60px_-20px_rgba(15,26,61,0.45)] md:ring-1 md:ring-black/[0.06]',
          open ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
        )}
      >
        {/* Đầu khung */}
        <header className="flex items-center gap-3 border-b border-black/[0.06] bg-card px-4 py-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-navy text-white">
            <IconSparkles className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-charcoal">{name}</div>
            <div className="truncate text-xs text-ink/55">Tư vấn chọn đồ điện tử</div>
          </div>
          {a.signedIn && messages.length > 0 && (
            <Button
              variant="ghost"
              size="icon-sm"
              title="Cuộc trò chuyện mới"
              aria-label="Cuộc trò chuyện mới"
              disabled={!!a.pending}
              onClick={() => void a.newChat()}
              className="rounded-full text-ink/60 hover:text-navy"
            >
              <IconMessagePlus className="size-5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Đóng trợ lý"
            onClick={() => setOpen(false)}
            className="rounded-full text-ink/60 hover:text-navy"
          >
            <IconX className="size-5" />
          </Button>
        </header>

        {/* Nội dung */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {!a.signedIn ? (
            <Welcome name={name}>
              <p className="mt-3 text-sm text-ink/70">
                Đăng nhập để hỏi trợ lý và lưu lại cuộc trò chuyện.
              </p>
              <Button asChild className="mt-4 rounded-lg">
                <Link to={`/dang-nhap?returnTo=${returnTo}`} onClick={() => setOpen(false)}>
                  Đăng nhập
                </Link>
              </Button>
            </Welcome>
          ) : a.loadError ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-ink/70">
              {a.loadError}
              <Button
                variant="outline"
                size="sm"
                onClick={() => void a.reload()}
                className="rounded-lg"
              >
                <IconRefresh /> Thử lại
              </Button>
            </div>
          ) : !a.loaded ? (
            <div className="flex justify-center py-10">
              <IconLoader2 className="size-6 animate-spin text-navy" />
            </div>
          ) : messages.length === 0 && !a.asking ? (
            <Welcome name={name}>
              <div className="mt-5 grid gap-2">
                {(productId ? productSamples : samples).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => submit(s)}
                    className="rounded-lg bg-card px-3.5 py-2.5 text-left text-sm text-charcoal ring-1 ring-ink/[0.08] transition hover:text-navy hover:ring-navy/40"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </Welcome>
          ) : (
            <div className="space-y-5">
              {messages.map((m) =>
                m.role === 'user' ? (
                  <UserBubble key={m.index} text={m.text} />
                ) : (
                  <AnswerBlock
                    key={m.index}
                    message={m}
                    cards={a.chat!.cards}
                    orders={a.chat!.orders}
                    onRate={(v) => void a.rate(m, v)}
                    onOpen={onOpenLink}
                  />
                ),
              )}
              {a.asking && <UserBubble text={a.asking} />}
              {a.pending && (
                <div className="flex gap-2.5">
                  <AssistantAvatar />
                  <div className="min-w-0 flex-1 pt-1">
                    {a.pending.text && (
                      <AssistantContent
                        text={a.pending.text}
                        cards={a.chat?.cards ?? {}}
                        orders={a.chat?.orders ?? {}}
                        streaming
                        onOpen={onOpenLink}
                      />
                    )}
                    {(a.pending.status || !a.pending.text) && (
                      <div className="mt-1 flex items-center gap-2 text-sm text-ink/55">
                        <IconLoader2 className="size-4 animate-spin text-navy" />
                        {a.pending.status ?? 'Đang suy nghĩ…'}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {/* Câu gợi ý của câu trả lời mới nhất */}
              {!a.pending && lastAssistant && lastAssistant.suggestions.length > 0 && !full && (
                <div className="flex flex-wrap gap-2 pl-10">
                  {lastAssistant.suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => submit(s)}
                      className="rounded-lg bg-card px-3 py-1.5 text-left text-[13px] text-navy ring-1 ring-navy/30 transition hover:bg-champagne-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Ô nhập */}
        {a.signedIn && a.loaded && (
          <footer className="border-t border-black/[0.06] bg-card px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
            {(a.problem || full) && (
              <div className="mb-2 flex items-start justify-between gap-2 rounded-lg bg-champagne-50 px-3 py-2 text-[13px] text-charcoal">
                <span>
                  {a.problem?.message ??
                    'Cuộc trò chuyện đã đủ dài. Mở cuộc mới để trợ lý trả lời nhanh và chính xác hơn.'}
                </span>
                {(full || a.problem?.code === 'CHAT_FULL') && (
                  <button
                    type="button"
                    onClick={() => void a.newChat()}
                    className="shrink-0 font-semibold text-navy hover:underline"
                  >
                    Cuộc mới
                  </button>
                )}
              </div>
            )}
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                maxLength={maxChars}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (a.problem && a.problem.code !== 'DAILY_LIMIT') a.clearProblem();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
                placeholder={
                  full
                    ? 'Mở cuộc trò chuyện mới để hỏi tiếp'
                    : productId
                      ? 'Hỏi về sản phẩm đang xem, hoặc bất cứ món nào…'
                      : 'Hỏi về sản phẩm, so sánh, chính sách…'
                }
                disabled={full || left === 0}
                aria-label="Câu hỏi cho trợ lý"
                className="max-h-[120px] min-h-10 flex-1 resize-none rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none placeholder:text-ink/40 focus:border-navy/50 focus:ring-2 focus:ring-champagne/40 disabled:bg-mist"
              />
              {a.pending ? (
                <Button
                  type="button"
                  size="icon"
                  onClick={a.stop}
                  aria-label="Dừng trả lời"
                  className="size-10 shrink-0 rounded-full bg-charcoal hover:bg-charcoal/90"
                >
                  <IconPlayerStopFilled className="size-4" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon"
                  disabled={!draft.trim() || full || left === 0}
                  aria-label="Gửi câu hỏi"
                  className="size-10 shrink-0 rounded-full"
                >
                  <IconArrowUp className="size-5" />
                </Button>
              )}
            </form>
            <div className="mt-1.5 flex justify-between gap-3 px-1 text-[11px] text-ink/45">
              <span>
                Câu hỏi được gửi tới Google Gemini để trả lời. AI có thể nhầm, hãy xem kỹ trang sản
                phẩm.
              </span>
              <span className="shrink-0">
                {draft.length > maxChars * 0.8
                  ? `${draft.length}/${maxChars}`
                  : `Còn ${left} câu hôm nay`}
              </span>
            </div>
          </footer>
        )}
      </section>
    </>
  );
}

function Welcome({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="pt-4 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-champagne-50 text-navy">
        <IconSparkles className="size-6" />
      </span>
      <h2 className="mt-3 font-semibold text-charcoal">Xin chào, mình là {name}</h2>
      <p className="mx-auto mt-1 max-w-xs text-sm text-ink/60">
        Mình giúp bạn chọn điện thoại, laptop, phụ kiện theo nhu cầu và túi tiền, so sánh máy, tìm
        shop bán rẻ và xem đơn hàng.
      </p>
      <div className="text-left">{children}</div>
    </div>
  );
}

function AssistantAvatar() {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-champagne-50 text-navy">
      <IconSparkles className="size-4" />
    </span>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-navy px-3.5 py-2 text-sm whitespace-pre-line break-words text-white">
        {text}
      </div>
    </div>
  );
}

function AnswerBlock({
  message,
  cards,
  orders,
  onRate,
  onOpen,
}: {
  message: AssistantMessage;
  cards: Parameters<typeof AssistantContent>[0]['cards'];
  orders: Parameters<typeof AssistantContent>[0]['orders'];
  onRate: (v: 'up' | 'down') => void;
  onOpen: () => void;
}) {
  return (
    <div className="flex gap-2.5">
      <AssistantAvatar />
      <div className="min-w-0 flex-1 pt-1">
        {message.error ? (
          <p className="text-sm text-ink/60">{message.text}</p>
        ) : (
          <>
            <AssistantContent text={message.text} cards={cards} orders={orders} onOpen={onOpen} />
            <div className="mt-2 flex gap-1">
              {(['up', 'down'] as const).map((v) => {
                const Icon = v === 'up' ? IconThumbUp : IconThumbDown;
                const on = message.feedback === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onRate(v)}
                    aria-pressed={on}
                    title={v === 'up' ? 'Hữu ích' : 'Không hữu ích'}
                    aria-label={v === 'up' ? 'Câu trả lời hữu ích' : 'Câu trả lời không hữu ích'}
                    className={cn(
                      'flex size-7 items-center justify-center rounded-full transition',
                      on
                        ? 'bg-champagne-50 text-navy'
                        : 'text-ink/35 hover:bg-mist hover:text-ink/70',
                    )}
                  >
                    <Icon className="size-4" />
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Đang cuộn xuống (đã qua đầu trang) thì true; cuộn lên hoặc ở đầu trang thì false */
function useTuckOnScroll(): boolean {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      setTucked(y > last && y > 160);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return tucked;
}
