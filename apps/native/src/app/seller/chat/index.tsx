import { Stack } from 'expo-router';
import { ConversationList } from '@/features/chat/conversation-list';

/** Kênh người bán › Tin nhắn: người mua nhắn cho shop */
export default function SellerChatList() {
  return (
    <>
      <Stack.Screen options={{ title: 'Tin nhắn' }} />
      <ConversationList role="SHOP" />
    </>
  );
}
