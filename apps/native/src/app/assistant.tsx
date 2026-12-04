/**
 * Trợ lý AI tư vấn mua hàng (AI-01..04), màn toàn trang: câu trả lời hiện dần, sản phẩm hiện thành thẻ (giá thật
 * từ database), câu hỏi gợi ý, dừng, đánh giá, mở cuộc trò chuyện mới. Tham số: ?productId= khi mở từ trang
 * sản phẩm (trợ lý biết khách đang xem món nào). Giống khung trợ lý của web (components/assistant).
 * Chưa có khóa GEMINI_API_KEY thì báo "chưa được cấu hình".
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Button,
  confirm,
  EmptyState,
  ErrorState,
  GradientView,
  IconButton,
  Ionicons,
  Loading,
  notifyError,
  T,
  TextInput,
} from '@/components/ui';
import { AssistantContent } from '@/features/assistant/content';
import { useAssistant, useAssistantSite, useAssistantStatus } from '@/features/assistant/hooks';
import type { AssistantMessage } from '@/lib/assistant-types';
import { useSession } from '@/lib/auth';
import { colors, radius, shadow, space } from '@/theme';

export default function AssistantScreen() {
  const session = useSession();
  const status = useAssistantStatus();
  const site = useAssistantSite();
  const title = site.name;

  if (session.status === 'loading' || status.isPending) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <Loading />
      </>
    );
  }
  if (status.isError) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <ErrorState error={status.error} onRetry={() => void status.refetch()} />
      </>
    );
  }
  if (!status.data.enabled || !status.data.configured) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <EmptyState
          icon="sparkles-outline"
          title={status.data.enabled ? `${title} chưa được cấu hình` : `${title} đang tạm tắt`}
          description={
            status.data.enabled
              ? 'Sàn chưa kết nối mô hình AI nên trợ lý chưa trả lời được. Bạn quay lại sau nhé.'
              : 'Quản trị viên đang tạm tắt trợ lý. Bạn quay lại sau nhé.'
          }
          action={
            <Button title="Về trang chủ" variant="outline" onPress={() => router.navigate('/')} />
          }
        />
      </>
    );
  }
  if (session.status === 'guest') {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <EmptyState
          icon="sparkles-outline"
          title={`Đăng nhập để hỏi ${title}`}
          description="Trợ lý tư vấn chọn máy, so giá giữa các shop và tra cứu đơn hàng của bạn."
          action={<Button title="Đăng nhập" onPress={() => router.push('/login')} />}
        />
      </>
    );
  }
  return <ChatView title={title} />;
}

function ChatView({ title }: { title: string }) {
  const params = useLocalSearchParams<{ productId?: string }>();
  const productId = params.productId || undefined;
  const status = useAssistantStatus();
  const site = useAssistantSite();
  const a = useAssistant();
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // Màn này chỉ hiện sau khi đã tải trạng thái (AssistantScreen), nên giới hạn ký tự luôn là số của máy chủ
  const maxChars = status.data?.maxQuestionChars;
  const left = status.data?.questionsLeftToday ?? 0;
  const messages = a.chat?.messages ?? [];
  const full = !!a.chat && a.chat.questionCount >= a.chat.maxQuestions;
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const busy = !!a.pending;

  // Có chữ mới thì cuộn xuống cuối
  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [messages.length, a.pending?.text, a.asking]);

  const send = (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setDraft('');
    void a.send(q, productId);
  };

  const startNew = async () => {
    if (busy) return;
    if (
      messages.length &&
      !(await confirm(
        'Mở cuộc trò chuyện mới?',
        'Cuộc trò chuyện hiện tại vẫn được lưu.',
        'Mở mới',
        false,
        'chatbubbles-outline',
      ))
    )
      return;
    await openNewChat();
  };

  const openNewChat = async () => {
    try {
      await a.newChat();
    } catch (e) {
      notifyError(e);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <IconButton
              name="create-outline"
              color={colors.onPrimary}
              onPress={() => void startNew()}
            />
          ),
        }}
      />
      {!a.loaded && !a.loadError ? (
        <Loading />
      ) : a.loadError ? (
        <ErrorState error={new Error(a.loadError)} onRetry={() => void a.load()} />
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ padding: space.md, gap: space.md, paddingBottom: space.lg }}
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 && !a.asking ? (
            <Welcome
              title={title}
              samples={productId ? site.productSamples : site.samples}
              forProduct={!!productId}
              onPick={send}
            />
          ) : null}

          {messages.map((m) =>
            m.role === 'user' ? (
              <UserBubble key={m.index} text={m.text} />
            ) : (
              <AssistantBubble key={m.index}>
                {m.error ? (
                  <T color={colors.danger}>{m.text || 'Trợ lý chưa trả lời được câu này.'}</T>
                ) : (
                  <AssistantContent
                    text={m.text}
                    cards={a.chat?.cards ?? {}}
                    orders={a.chat?.orders ?? {}}
                  />
                )}
                {!m.error ? <Feedback message={m} onRate={(v) => void a.rate(m, v)} /> : null}
              </AssistantBubble>
            ),
          )}

          {a.asking ? <UserBubble text={a.asking} /> : null}
          {a.pending ? (
            <AssistantBubble>
              {a.pending.text ? (
                <AssistantContent
                  text={a.pending.text}
                  cards={a.chat?.cards ?? {}}
                  orders={a.chat?.orders ?? {}}
                  streaming
                />
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <T muted>{a.pending.status ?? 'Đang suy nghĩ…'}</T>
                </View>
              )}
            </AssistantBubble>
          ) : null}

          {/* Câu hỏi gợi ý sau câu trả lời gần nhất */}
          {!busy && lastAssistant && lastAssistant.suggestions.length > 0 && !full ? (
            <View style={{ gap: 6, paddingLeft: 38 }}>
              {lastAssistant.suggestions.map((s) => (
                <SuggestionChip key={s} text={s} onPress={() => send(s)} />
              ))}
            </View>
          ) : null}

          {a.problem ? (
            <View
              style={{
                flexDirection: 'row',
                gap: 8,
                backgroundColor: colors.dangerSoft,
                borderRadius: radius.md,
                padding: space.md,
              }}
            >
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <T style={{ flex: 1 }} color={colors.danger}>
                {a.problem.message}
              </T>
            </View>
          ) : null}
          {full || a.problem?.code === 'CHAT_FULL' ? (
            <Button
              title="Mở cuộc trò chuyện mới"
              variant="outline"
              icon="create-outline"
              onPress={() => void openNewChat()}
            />
          ) : null}
        </ScrollView>
      )}

      {/* Ô nhập */}
      <SafeAreaView
        edges={['bottom']}
        style={{
          backgroundColor: colors.card,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingHorizontal: space.md,
          paddingTop: space.sm,
          paddingBottom: space.sm,
          gap: 6,
        }}
      >
        {productId ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="cube-outline" size={12} color={colors.primary} />
            <T variant="caption" color={colors.primary}>
              Trợ lý biết bạn đang xem sản phẩm nào
            </T>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          <TextInput
            value={draft}
            onChangeText={(t) => setDraft(maxChars === undefined ? t : t.slice(0, maxChars))}
            placeholder={full ? 'Cuộc trò chuyện đã đủ câu hỏi' : `Hỏi ${title}…`}
            placeholderTextColor={colors.faint}
            multiline
            editable={!full && left > 0}
            style={{
              flex: 1,
              maxHeight: 110,
              minHeight: 44,
              backgroundColor: colors.bg,
              borderRadius: radius.md,
              paddingHorizontal: 14,
              paddingTop: 11,
              paddingBottom: 11,
              fontSize: 15,
              color: colors.text,
            }}
          />
          {busy ? (
            <RoundButton icon="stop" onPress={a.stop} />
          ) : (
            <RoundButton
              icon="arrow-up"
              disabled={!draft.trim() || full || left <= 0}
              onPress={() => send(draft)}
            />
          )}
        </View>
        <T variant="caption" center style={{ fontSize: 11 }}>
          {left > 0
            ? `Còn ${left} câu hỏi hôm nay`
            : 'Bạn đã hết lượt hỏi hôm nay, quay lại vào ngày mai nhé'}{' '}
          · Trợ lý có thể nhầm, bạn kiểm tra lại giá ở trang sản phẩm
        </T>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

/** Lời chào và câu hỏi mẫu khi chưa hỏi gì */
function Welcome({
  title,
  samples,
  forProduct,
  onPick,
}: {
  title: string;
  samples: string[];
  forProduct: boolean;
  onPick: (text: string) => void;
}) {
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.lg }}>
      <GradientView
        style={{
          width: 72,
          height: 72,
          borderRadius: radius.round,
          alignItems: 'center',
          justifyContent: 'center',
          ...shadow,
        }}
      >
        <Ionicons name="sparkles" size={34} color={colors.onPrimary} />
      </GradientView>
      <T variant="title" center>
        Xin chào, mình là {title}
      </T>
      <T muted center style={{ paddingHorizontal: space.lg }}>
        {forProduct
          ? 'Hỏi mình về sản phẩm bạn đang xem: có đáng mua không, shop nào rẻ hơn, nên mua kèm gì.'
          : 'Mình giúp bạn chọn máy, so sánh, so giá giữa các shop và tra cứu đơn hàng.'}
      </T>
      <View style={{ alignSelf: 'stretch', gap: 8, marginTop: space.sm }}>
        {samples.map((s) => (
          <SuggestionChip key={s} text={s} onPress={() => onPick(s)} />
        ))}
      </View>
    </View>
  );
}

function SuggestionChip({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: colors.card,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.primaryBorder,
        paddingHorizontal: 12,
        paddingVertical: 10,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name="sparkles-outline" size={14} color={colors.primary} />
      <T style={{ flex: 1, fontSize: 13.5 }} color={colors.heading}>
        {text}
      </T>
      <Ionicons name="arrow-forward" size={14} color={colors.primary} />
    </Pressable>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '85%' }}>
      <GradientView
        style={{
          borderRadius: radius.lg,
          borderBottomRightRadius: radius.sm / 2,
          paddingHorizontal: 14,
          paddingVertical: 10,
        }}
      >
        <T color={colors.onPrimary} style={{ fontSize: 14.5, lineHeight: 21 }}>
          {text}
        </T>
      </GradientView>
    </View>
  );
}

function AssistantBubble({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <GradientView
        style={{
          width: 30,
          height: 30,
          borderRadius: radius.round,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="sparkles" size={15} color={colors.onPrimary} />
      </GradientView>
      <View
        style={{
          flex: 1,
          backgroundColor: colors.card,
          borderRadius: radius.lg,
          borderTopLeftRadius: radius.sm / 2,
          padding: 12,
          gap: 8,
          ...shadow,
        }}
      >
        {children}
      </View>
    </View>
  );
}

function Feedback({
  message,
  onRate,
}: {
  message: AssistantMessage;
  onRate: (v: 'up' | 'down') => void;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', marginTop: 2 }}>
      <Pressable hitSlop={8} onPress={() => onRate('up')}>
        <Ionicons
          name={message.feedback === 'up' ? 'thumbs-up' : 'thumbs-up-outline'}
          size={16}
          color={message.feedback === 'up' ? colors.success : colors.faint}
        />
      </Pressable>
      <Pressable hitSlop={8} onPress={() => onRate('down')}>
        <Ionicons
          name={message.feedback === 'down' ? 'thumbs-down' : 'thumbs-down-outline'}
          size={16}
          color={message.feedback === 'down' ? colors.danger : colors.faint}
        />
      </Pressable>
      {message.feedback ? (
        <T variant="caption" style={{ fontSize: 11 }}>
          Cảm ơn bạn đã đánh giá
        </T>
      ) : null}
    </View>
  );
}

/** Nút tròn gửi / dừng (nút chỉ có icon nên được bo tròn) */
function RoundButton({
  icon,
  onPress,
  disabled,
}: {
  icon: 'arrow-up' | 'stop';
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={{ opacity: disabled ? 0.4 : 1 }}>
      <GradientView
        style={{
          width: 44,
          height: 44,
          borderRadius: radius.round,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={20} color={colors.onPrimary} />
      </GradientView>
    </Pressable>
  );
}
