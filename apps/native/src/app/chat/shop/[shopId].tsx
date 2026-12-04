import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { RequireAuth } from '@/components/guards';
import { Button, EmptyState, Loading } from '@/components/ui';
import { openConversation } from '@/features/chat/hooks';
import { useSession } from '@/lib/auth';
import { errorMessage } from '@/lib/query';

/**
 * "Chat với shop" (MSG-01): mở (hoặc lấy lại) cuộc trò chuyện với shop rồi sang /chat/[id].
 * ?productId= hoặc ?shopOrderId=&code= thì màn chat hỏi có gửi thẻ đó không.
 */
export default function OpenShopChat() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Chat với shop' }} />
      <Opener />
    </RequireAuth>
  );
}

function Opener() {
  const p = useLocalSearchParams<{
    shopId: string;
    productId?: string;
    shopOrderId?: string;
    code?: string;
  }>();
  const session = useSession();
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (session.status !== 'user') return;
    let cancelled = false;
    openConversation(p.shopId)
      .then((conv) => {
        if (cancelled) return;
        const params: Record<string, string> = { id: conv.id };
        if (p.shopOrderId)
          Object.assign(params, {
            attach: 'ORDER',
            shopOrderId: p.shopOrderId,
            code: p.code ?? '',
          });
        else if (p.productId) Object.assign(params, { attach: 'PRODUCT', productId: p.productId });
        router.replace({ pathname: '/chat/[id]', params: params as { id: string } });
      })
      .catch((e) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [p.shopId, p.productId, p.shopOrderId, p.code, session.status, attempt]);
  if (error) {
    return (
      <EmptyState
        icon="chatbubbles-outline"
        title="Chưa mở được cuộc trò chuyện"
        description={errorMessage(error)}
        action={
          <Button
            title="Thử lại"
            variant="outline"
            onPress={() => {
              setError(null);
              setAttempt((a) => a + 1);
            }}
          />
        }
      />
    );
  }
  return <Loading />;
}
