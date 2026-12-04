/**
 * Khung chat một cuộc trò chuyện (MSG-01), dùng chung cho người mua và Kênh người bán:
 * tin hiện ngay khi bấm gửi (mờ), tin mới tới qua Socket.IO, cuộn lên đầu để tải tin cũ hơn.
 * Giống apps/web/src/components/chat/chat-window.tsx. Danh sách đảo ngược (tin mới nhất ở dưới).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Badge,
  Button,
  ErrorState,
  IconButton,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  T,
  TextInput,
} from '@/components/ui';
import { NOTIFICATIONS_KEY } from '@/features/notifications/hooks';
import { API, api, fileField } from '@/lib/api';
import type { ProductDetail } from '@/lib/catalog-types';
import type { ChatAttach, ChatMessage, ChatRole, Conversation } from '@/lib/chat-types';
import { colors, radius } from '@/theme';
import {
  appendMessage,
  CHAT_KEY,
  CHAT_UNREAD_KEY,
  chronological,
  conversationKey,
  useConversation,
  useMessages,
} from './hooks';
import { ChatImage, MessageBody } from './parts';
import { OrderPicker, ProductPicker } from './pickers';
import { useRealtime } from './realtime';
import { dayLabel, messageTime, sameDay } from './time';

const MAX_TEXT = 1000;

type Draft =
  | { type: 'TEXT'; text: string }
  | {
      type: 'IMAGE';
      uri: string;
      fileName?: string | null;
      mimeType?: string | null;
      imageKey?: string;
    }
  | { type: 'PRODUCT'; productId: string; label: string }
  | { type: 'ORDER'; shopOrderId: string; label: string };

interface Pending {
  clientKey: string;
  draft: Draft;
  error: string | null;
}

/** Gợi ý gửi thẻ sản phẩm/đơn mang từ nút "Chat với shop" */
function AttachOffer({
  attach,
  onSend,
  onDismiss,
}: {
  attach: ChatAttach;
  onSend: (d: Draft) => void;
  onDismiss: () => void;
}) {
  const productId = attach.kind === 'PRODUCT' ? attach.productId : undefined;
  const product = useQuery({
    queryKey: [...CHAT_KEY, 'attach-product', productId],
    queryFn: () => api<ProductDetail>(`${API.market}/products/${productId}`),
    enabled: !!productId,
  });
  if (attach.kind === 'PRODUCT' && product.isError) return null;
  const p = product.data;
  const label =
    attach.kind === 'ORDER' ? `Đơn ${attach.code}` : p ? p.name : 'Sản phẩm bạn đang xem';
  return (
    <Row style={{ padding: 8, backgroundColor: colors.primarySoft, borderRadius: radius.sm }}>
      {p?.images[0] ? (
        <Img uri={p.images[0].url} size={40} style={{ borderRadius: radius.sm }} />
      ) : (
        <Ionicons
          name={attach.kind === 'ORDER' ? 'receipt-outline' : 'cube-outline'}
          size={24}
          color={colors.primary}
        />
      )}
      <View style={{ flex: 1 }}>
        <T variant="caption">
          {attach.kind === 'ORDER' ? 'Gửi đơn này cho shop?' : 'Gửi sản phẩm này cho shop?'}
        </T>
        <T numberOfLines={1}>{label}</T>
      </View>
      <Button
        title="Gửi"
        small
        disabled={attach.kind === 'PRODUCT' && !p}
        onPress={() =>
          onSend(
            attach.kind === 'ORDER'
              ? { type: 'ORDER', shopOrderId: attach.shopOrderId, label }
              : { type: 'PRODUCT', productId: attach.productId, label },
          )
        }
      />
      <IconButton name="close" size={18} onPress={onDismiss} />
    </Row>
  );
}

function PendingBody({ draft }: { draft: Draft }) {
  if (draft.type === 'IMAGE') return <ChatImage localUri={draft.uri} />;
  const text =
    draft.type === 'TEXT'
      ? draft.text
      : draft.type === 'PRODUCT'
        ? `[Sản phẩm] ${draft.label}`
        : `[Đơn hàng] ${draft.label}`;
  return (
    <View
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radius.lg,
        borderBottomRightRadius: radius.sm / 2,
        backgroundColor: colors.primary,
      }}
    >
      <T color={colors.onPrimary}>{text}</T>
    </View>
  );
}

function ChatHeaderTitle({ conv }: { conv: Conversation }) {
  const buyerView = conv.role === 'BUYER';
  return (
    <View>
      <T variant="subtitle" numberOfLines={1}>
        {buyerView ? conv.shop.name : conv.buyer.name}
      </T>
      {buyerView && conv.shop.suspended ? (
        <T variant="caption" color={colors.warning}>
          Shop đang tạm ngưng
        </T>
      ) : null}
    </View>
  );
}

/** Một dòng của danh sách: tin đã lưu hoặc tin đang gửi */
type ListItem = { kind: 'msg'; m: ChatMessage; showDay: boolean } | { kind: 'pending'; p: Pending };

/** Một tin đã lưu (kèm nhãn ngày khi sang ngày mới). `receipt`: "Đã xem"/"Đã gửi" ở tin cuối của mình */
const MessageRow = memo(function MessageRow({
  m,
  showDay,
  mine,
  role,
  receipt,
}: {
  m: ChatMessage;
  showDay: boolean;
  mine: boolean;
  role: ChatRole;
  receipt: string | null;
}) {
  return (
    <View>
      {showDay ? (
        <View style={{ alignItems: 'center', marginVertical: 8 }}>
          <Badge label={dayLabel(m.createdAt)} />
        </View>
      ) : null}
      <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 2 }}>
        <View style={{ maxWidth: '80%' }}>
          <MessageBody m={m} mine={mine} role={role} />
        </View>
        <T variant="caption" style={{ fontSize: 11 }}>
          {messageTime(m.createdAt)}
          {receipt ? ` · ${receipt}` : ''}
        </T>
      </View>
    </View>
  );
});

/** Tin đang gửi (mờ); lỗi thì có nút Gửi lại / Bỏ */
const PendingRow = memo(function PendingRow({
  p,
  onRetry,
  onDrop,
}: {
  p: Pending;
  onRetry: (p: Pending) => void;
  onDrop: (clientKey: string) => void;
}) {
  return (
    <View style={{ alignItems: 'flex-end', gap: 2, opacity: p.error ? 1 : 0.6 }}>
      <PendingBody draft={p.draft} />
      {p.error ? (
        <Row gap={8}>
          <T variant="caption" color={colors.danger}>
            {p.error}
          </T>
          <Pressable onPress={() => onRetry(p)}>
            <T variant="caption" color={colors.primary}>
              Gửi lại
            </T>
          </Pressable>
          <Pressable onPress={() => onDrop(p.clientKey)}>
            <T variant="caption">Bỏ</T>
          </Pressable>
        </Row>
      ) : (
        <T variant="caption">Đang gửi…</T>
      )}
    </View>
  );
});

export function ChatWindow({
  conversationId,
  initialAttach,
}: {
  conversationId: string;
  initialAttach?: ChatAttach | null;
}) {
  useRealtime();
  const qc = useQueryClient();
  const conv = useConversation(conversationId);
  const msgs = useMessages(conversationId);
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState('');
  const [picker, setPicker] = useState<'product' | 'order' | null>(null);
  const [attach, setAttach] = useState<ChatAttach | null>(initialAttach ?? null);
  const role: ChatRole | undefined = conv.data?.role;

  // Mở cuộc hoặc có tin mới của bên kia: đánh dấu đã đọc
  const { mutate: markRead, isPending: reading } = useMutation({
    mutationFn: () =>
      api<Conversation>(`${API.market}/conversations/${conversationId}/read`, { method: 'POST' }),
    onSuccess: (c) => {
      qc.setQueryData(conversationKey(conversationId), c);
      void qc.invalidateQueries({ queryKey: [...CHAT_KEY, 'conversations'] });
      void qc.invalidateQueries({ queryKey: CHAT_UNREAD_KEY });
      void qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
    },
  });
  const unread = conv.data?.unread ?? 0;
  const readFor = useRef<string | null>(null);
  const readKey = `${unread}:${conv.data?.lastMessageAt ?? ''}`;
  useEffect(() => {
    if (unread > 0 && !reading && readFor.current !== readKey) {
      readFor.current = readKey;
      markRead();
    }
  }, [unread, reading, readKey, markRead]);

  const messages = useMemo(() => chronological(msgs.data), [msgs.data]);
  const shown = useMemo(
    () =>
      pending.filter(
        (p) => !messages.some((m) => m.senderRole === role && m.clientKey === p.clientKey),
      ),
    [pending, messages, role],
  );

  // ----- gửi
  const deliver = useCallback(
    async (p: Pending) => {
      setPending((list) =>
        list.map((x) => (x.clientKey === p.clientKey ? { ...x, error: null } : x)),
      );
      try {
        const d = p.draft;
        let body: Record<string, string> = { clientKey: p.clientKey, type: d.type };
        if (d.type === 'TEXT') body = { ...body, text: d.text };
        if (d.type === 'PRODUCT') body = { ...body, productId: d.productId };
        if (d.type === 'ORDER') body = { ...body, shopOrderId: d.shopOrderId };
        if (d.type === 'IMAGE') {
          let imageKey = d.imageKey;
          if (!imageKey) {
            const form = new FormData();
            form.append('file', fileField(d));
            imageKey = (
              await api<{ key: string }>(`${API.market}/uploads/chat-image`, {
                method: 'POST',
                formData: form,
                query: { conversationId },
              })
            ).key;
            const key = imageKey;
            // Ảnh đã lên: gửi lại (nếu lỗi) dùng đúng ảnh này
            setPending((list) =>
              list.map((x) =>
                x.clientKey === p.clientKey && x.draft.type === 'IMAGE'
                  ? { ...x, draft: { ...x.draft, imageKey: key } }
                  : x,
              ),
            );
          }
          body = { ...body, imageKey };
        }
        const msg = await api<ChatMessage>(
          `${API.market}/conversations/${conversationId}/messages`,
          { method: 'POST', body },
        );
        appendMessage(qc, msg);
        setPending((list) => list.filter((x) => x.clientKey !== p.clientKey));
        void qc.invalidateQueries({ queryKey: conversationKey(conversationId) });
        void qc.invalidateQueries({ queryKey: [...CHAT_KEY, 'conversations'] });
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Chưa gửi được tin nhắn.';
        setPending((list) =>
          list.map((x) => (x.clientKey === p.clientKey ? { ...x, error: message } : x)),
        );
      }
    },
    [qc, conversationId],
  );
  const retry = useCallback((p: Pending) => void deliver(p), [deliver]);
  const drop = useCallback(
    (clientKey: string) => setPending((list) => list.filter((x) => x.clientKey !== clientKey)),
    [],
  );
  const send = (draft: Draft) => {
    const p: Pending = { clientKey: Crypto.randomUUID(), draft, error: null };
    setPending((list) => [...list, p]);
    void deliver(p);
  };
  const sendText = () => {
    const t = text.trim();
    if (!t) return;
    send({ type: 'TEXT', text: t });
    setText('');
  };
  const pickImage = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    const type = a.mimeType ?? 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) {
      notify('Chỉ gửi được ảnh JPG, PNG hoặc WebP.');
      return;
    }
    send({ type: 'IMAGE', uri: a.uri, fileName: a.fileName, mimeType: type });
  };

  // Danh sách đảo ngược: phần tử đầu là tin mới nhất (nằm dưới cùng)
  const rows = useMemo<ListItem[]>(() => {
    const out: ListItem[] = messages.map((m, i) => {
      const prev = messages[i - 1];
      return { kind: 'msg', m, showDay: !prev || !sameDay(prev.createdAt, m.createdAt) };
    });
    for (const p of shown) out.push({ kind: 'pending', p });
    return out.reverse();
  }, [messages, shown]);

  if (conv.isPending) return <Loading />;
  if (conv.isError || !conv.data) {
    return (
      <View style={{ flex: 1 }}>
        <ErrorState error={conv.error} onRetry={() => void conv.refetch()} />
        <Button title="Về danh sách tin nhắn" variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }
  const c = conv.data;
  const lastOwn = [...messages].reverse().find((m) => m.senderRole === c.role);
  // Trạng thái đã xem chỉ hiện ở tin cuối của mình, khi không còn tin đang gửi
  const receipt = shown.length === 0 ? (c.otherUnread === 0 ? 'Đã xem' : 'Đã gửi') : null;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <Stack.Screen
        options={{
          headerTitle: () => <ChatHeaderTitle conv={c} />,
          headerRight:
            c.role === 'BUYER'
              ? () => (
                  <Button
                    title="Xem shop"
                    variant="ghost"
                    small
                    onPress={() => router.push(`/shop/${c.shop.id}`)}
                  />
                )
              : undefined,
        }}
      />
      {msgs.isPending ? (
        <Loading />
      ) : msgs.isError ? (
        <ErrorState error={msgs.error} onRetry={() => void msgs.refetch()} />
      ) : (
        <FlatList
          inverted
          data={rows}
          keyExtractor={(r) => (r.kind === 'msg' ? r.m.id : r.p.clientKey)}
          contentContainerStyle={{ padding: 12, gap: 6 }}
          onEndReached={() => {
            if (msgs.hasNextPage && !msgs.isFetchingNextPage) void msgs.fetchNextPage();
          }}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            msgs.isFetchingNextPage ? (
              <Loading full={false} />
            ) : !msgs.hasNextPage ? (
              <T variant="caption" center style={{ paddingVertical: 8 }}>
                {messages.length === 0
                  ? c.role === 'BUYER'
                    ? 'Hãy gửi lời chào hoặc câu hỏi cho shop.'
                    : 'Chưa có tin nhắn.'
                  : 'Bắt đầu cuộc trò chuyện'}
              </T>
            ) : undefined
          }
          renderItem={({ item: r }) =>
            r.kind === 'pending' ? (
              <PendingRow p={r.p} onRetry={retry} onDrop={drop} />
            ) : (
              <MessageRow
                m={r.m}
                showDay={r.showDay}
                mine={r.m.senderRole === c.role}
                role={c.role}
                receipt={r.m.id === lastOwn?.id ? receipt : null}
              />
            )
          }
        />
      )}

      <SafeAreaView
        edges={['bottom']}
        style={{
          backgroundColor: colors.card,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          padding: 8,
          gap: 8,
        }}
      >
        {attach ? (
          <AttachOffer
            attach={attach}
            onDismiss={() => setAttach(null)}
            onSend={(d) => {
              send(d);
              setAttach(null);
            }}
          />
        ) : null}
        <Row gap={4} style={{ alignItems: 'flex-end' }}>
          <IconButton name="image-outline" color={colors.muted} onPress={() => void pickImage()} />
          {!c.shop.suspended ? (
            <IconButton
              name="cube-outline"
              color={colors.muted}
              onPress={() => setPicker('product')}
            />
          ) : null}
          {c.role === 'BUYER' ? (
            <IconButton
              name="receipt-outline"
              color={colors.muted}
              onPress={() => setPicker('order')}
            />
          ) : null}
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MAX_TEXT}
            placeholder="Nhập tin nhắn…"
            placeholderTextColor={colors.faint}
            style={{
              flex: 1,
              maxHeight: 120,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: radius.lg,
              paddingHorizontal: 12,
              paddingVertical: 8,
              fontSize: 15,
              color: colors.text,
            }}
          />
          <IconButton
            name="send"
            color={text.trim() ? colors.primary : colors.faint}
            onPress={sendText}
          />
        </Row>
      </SafeAreaView>

      <ProductPicker
        shopId={c.shop.id}
        visible={picker === 'product'}
        onClose={() => setPicker(null)}
        onPick={(productId, name) => {
          setPicker(null);
          send({ type: 'PRODUCT', productId, label: name });
        }}
      />
      {c.role === 'BUYER' ? (
        <OrderPicker
          shopId={c.shop.id}
          visible={picker === 'order'}
          onClose={() => setPicker(null)}
          onPick={(shopOrderId, code) => {
            setPicker(null);
            send({ type: 'ORDER', shopOrderId, label: code });
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Đọc thẻ đính kèm từ tham số route (attach=PRODUCT&productId=... hoặc attach=ORDER&shopOrderId=...&code=...) */
export function attachFromParams(p: {
  attach?: string;
  productId?: string;
  shopOrderId?: string;
  code?: string;
}): ChatAttach | null {
  if (p.attach === 'PRODUCT' && p.productId) return { kind: 'PRODUCT', productId: p.productId };
  if (p.attach === 'ORDER' && p.shopOrderId)
    return { kind: 'ORDER', shopOrderId: p.shopOrderId, code: p.code ?? '' };
  return null;
}
