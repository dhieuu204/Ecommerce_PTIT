import { Stack, useLocalSearchParams } from 'expo-router';
import { RequireAuth } from '@/components/guards';
import { attachFromParams, ChatWindow } from '@/features/chat/chat-window';

/** Một cuộc trò chuyện (người mua). Tham số attach/productId/shopOrderId/code: hỏi có gửi thẻ đó không */
export default function BuyerChat() {
  const p = useLocalSearchParams<{
    id: string;
    attach?: string;
    productId?: string;
    shopOrderId?: string;
    code?: string;
  }>();
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Tin nhắn' }} />
      <ChatWindow key={p.id} conversationId={p.id} initialAttach={attachFromParams(p)} />
    </RequireAuth>
  );
}
