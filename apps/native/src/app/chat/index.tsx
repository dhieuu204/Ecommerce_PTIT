import { Stack } from 'expo-router';
import { RequireAuth } from '@/components/guards';
import { ConversationList } from '@/features/chat/conversation-list';

/** Tin nhắn của tôi (vai người mua) */
export default function BuyerChatList() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Tin nhắn' }} />
      <ConversationList role="BUYER" />
    </RequireAuth>
  );
}
