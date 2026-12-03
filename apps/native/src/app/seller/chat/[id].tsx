import { Stack, useLocalSearchParams } from 'expo-router';
import { ChatWindow } from '@/features/chat/chat-window';

/** Kênh người bán › một cuộc trò chuyện với người mua */
export default function SellerChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: 'Tin nhắn' }} />
      <ChatWindow key={id} conversationId={id} />
    </>
  );
}
