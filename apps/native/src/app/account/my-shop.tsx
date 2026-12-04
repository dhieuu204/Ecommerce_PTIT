import { router, Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Button,
  ErrorState,
  Ionicons,
  Loading,
  Row,
  Screen,
  Section,
  T,
  type IconName,
} from '@/components/ui';
import { describeChange, ShopSummary } from '@/features/account/shop-parts';
import { useMyShop } from '@/hooks/use-my-shop';
import { formatDate, formatDateTime } from '@/lib/format';
import type { MyShop } from '@/lib/types';
import { colors, radius } from '@/theme';

/**
 * Shop của tôi (SHP-01, SHP-02): nội dung đổi theo trạng thái GET /shops/me.
 * NONE: mời mở shop · PENDING: chờ duyệt · REJECTED: lý do + sửa và nộp lại · ACTIVE: vào Kênh người bán.
 * SUSPENDED: admin đình chỉ: lý do + vẫn vào Kênh người bán để sửa hàng.
 */
export default function MyShopScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Shop của tôi' }} />
      <MyShopView />
    </RequireAuth>
  );
}

function MyShopView() {
  const shop = useMyShop();
  if (shop.isPending) return <Loading />;
  if (shop.isError || !shop.data)
    return <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />;
  const data = shop.data;
  const body = (() => {
    switch (data.status) {
      case 'NONE':
        return <InviteCard />;
      case 'PENDING':
        return <PendingCard data={data} />;
      case 'REJECTED':
        return <RejectedCard data={data} />;
      case 'ACTIVE':
        return <ActiveCard data={data} />;
      case 'SUSPENDED':
        return <SuspendedCard data={data} />;
      default:
        return (
          <Notice tone="warning" icon="alert-circle-outline">
            Shop đang ở trạng thái chưa hỗ trợ trên ứng dụng. Bạn liên hệ hỗ trợ để biết thêm.
          </Notice>
        );
    }
  })();
  return (
    <Screen onRefresh={() => void shop.refetch()} refreshing={shop.isRefetching}>
      {body}
    </Screen>
  );
}

const STEPS = ['Nộp hồ sơ', 'Admin duyệt', 'Bắt đầu bán'];

/** Thanh 3 bước */
function Progress({ current, failed }: { current: 0 | 1 | 2 | 3; failed?: boolean }) {
  return (
    <Row gap={4}>
      {STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        const bg = done
          ? colors.primary
          : active
            ? failed
              ? colors.danger
              : colors.primary
            : colors.card;
        return (
          <Row key={label} gap={4} style={{ flex: 1 }}>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: radius.round,
                backgroundColor: bg,
                borderWidth: 1,
                borderColor: done || active ? bg : colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {done ? (
                <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
              ) : (
                <T variant="caption" color={active ? colors.onPrimary : colors.muted}>
                  {i + 1}
                </T>
              )}
            </View>
            <T
              variant="caption"
              bold={active}
              color={active || done ? colors.text : colors.muted}
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {label}
            </T>
          </Row>
        );
      })}
    </Row>
  );
}

function Notice({
  tone,
  icon,
  children,
}: {
  tone: 'warning' | 'danger' | 'info';
  icon: IconName;
  children: ReactNode;
}) {
  const fg = { warning: colors.warning, danger: colors.danger, info: colors.info }[tone];
  const bg = { warning: colors.warningSoft, danger: colors.dangerSoft, info: colors.infoSoft }[
    tone
  ];
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 8,
        backgroundColor: bg,
        borderRadius: radius.sm,
        padding: 10,
      }}
    >
      <Ionicons name={icon} size={18} color={fg} />
      <T style={{ flex: 1 }}>{children}</T>
    </View>
  );
}

/** Ô trạng thái lớn: icon tròn + tiêu đề + mô tả + nút */
function StatusPanel({
  tone,
  icon,
  badge,
  title,
  children,
  actions,
}: {
  tone: 'pending' | 'danger' | 'success';
  icon: IconName;
  badge: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const fg = { pending: colors.warning, danger: colors.danger, success: colors.success }[tone];
  const bg = {
    pending: colors.warningSoft,
    danger: colors.dangerSoft,
    success: colors.successSoft,
  }[tone];
  return (
    <View style={{ gap: 10 }}>
      <Row style={{ alignItems: 'flex-start' }} gap={12}>
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: radius.round,
            backgroundColor: bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={24} color={fg} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Badge label={badge} tone={tone === 'pending' ? 'warning' : tone} />
          <T variant="subtitle">{title}</T>
          {children}
        </View>
      </Row>
      {actions ? <Row wrap>{actions}</Row> : null}
    </View>
  );
}

function InviteCard() {
  const perks: Array<{ icon: IconName; title: string; text: string }> = [
    { icon: 'pricetag-outline', title: 'Phí sàn 5%', text: 'Chỉ tính trên đơn giao thành công.' },
    {
      icon: 'car-outline',
      title: 'Giao qua GHN',
      text: 'Shipper tới lấy hàng tại địa chỉ của bạn.',
    },
    {
      icon: 'business-outline',
      title: 'Rút tiền về ngân hàng',
      text: 'Tiền bán hàng vào tài khoản bạn khai.',
    },
  ];
  const prepare = [
    'Tên shop (không trùng shop khác) và mô tả ngắn',
    'Logo JPG, PNG hoặc WebP',
    'Số điện thoại và địa chỉ lấy hàng',
    'Tài khoản ngân hàng nhận tiền bán hàng',
  ];
  return (
    <>
      <Section>
        <Ionicons name="storefront-outline" size={36} color={colors.primary} />
        <T variant="title">Mở shop trên HK Shop</T>
        <T muted>
          Nộp một hồ sơ duy nhất. Admin duyệt xong là bạn vào Kênh người bán, đăng sản phẩm và nhận
          đơn.
        </T>
        <Button
          title="Đăng ký mở shop"
          icon="arrow-forward"
          onPress={() => router.push('/account/shop-apply')}
        />
        {perks.map((p) => (
          <Row key={p.title} style={{ alignItems: 'flex-start' }}>
            <Ionicons name={p.icon} size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <T bold>{p.title}</T>
              <T variant="caption">{p.text}</T>
            </View>
          </Row>
        ))}
      </Section>
      <Section title="Chuẩn bị trước khi nộp">
        <T variant="caption">Hồ sơ gồm 3 phần, điền trên một trang.</T>
        {prepare.map((t) => (
          <Row key={t}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
            <T style={{ flex: 1 }}>{t}</T>
          </Row>
        ))}
      </Section>
    </>
  );
}

function PendingCard({ data }: { data: MyShop }) {
  const [open, setOpen] = useState(false);
  const app = data.application;
  return (
    <>
      <Section title="Hồ sơ mở shop">
        <Progress current={1} />
        <StatusPanel
          tone="pending"
          icon="hourglass-outline"
          badge="Chờ duyệt"
          title="Hồ sơ đang chờ duyệt"
          actions={
            <>
              <Button
                title={open ? 'Ẩn hồ sơ đã nộp' : 'Xem hồ sơ đã nộp'}
                variant="outline"
                small
                icon="document-text-outline"
                onPress={() => setOpen((v) => !v)}
              />
              <Button
                title="Sửa và nộp lại"
                small
                onPress={() => router.push('/account/shop-apply')}
              />
            </>
          }
        >
          {app ? (
            <T variant="caption">
              Phiên bản {app.version} · nộp lúc {formatDateTime(app.submittedAt)}
            </T>
          ) : null}
          <T muted>Thường được duyệt trong 1 ngày làm việc. Kết quả hiện ngay tại màn này.</T>
        </StatusPanel>
      </Section>
      {open && data.shop ? (
        <Section title="Hồ sơ đã nộp">
          <T variant="caption">Nộp lại sẽ thay bản đang chờ.</T>
          <ShopSummary shop={data.shop} />
        </Section>
      ) : null}
    </>
  );
}

function RejectedCard({ data }: { data: MyShop }) {
  const app = data.application;
  return (
    <>
      <Section title="Hồ sơ mở shop">
        <Progress current={1} failed />
        <StatusPanel
          tone="danger"
          icon="alert-circle-outline"
          badge="Bị từ chối"
          title="Hồ sơ chưa được duyệt"
          actions={
            <Button title="Sửa và nộp lại" onPress={() => router.push('/account/shop-apply')} />
          }
        >
          {app?.rejectReason ? (
            <View
              style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.sm, padding: 8 }}
            >
              <T color={colors.danger}>{app.rejectReason}</T>
            </View>
          ) : null}
          {app ? (
            <T variant="caption">
              Phiên bản {app.version}
              {app.decidedAt ? ` · xét ngày ${formatDate(app.decidedAt)}` : ''}
            </T>
          ) : null}
          <T muted>
            Bạn sửa theo lý do trên rồi nộp lại, hồ sơ cũ được giữ nguyên để bạn sửa tiếp.
          </T>
        </StatusPanel>
      </Section>
      {data.shop ? (
        <Section title="Hồ sơ đã nộp">
          <ShopSummary shop={data.shop} />
        </Section>
      ) : null}
    </>
  );
}

function ActiveCard({ data }: { data: MyShop }) {
  const shop = data.shop;
  const app = data.application;
  const change = data.changeRequest;
  return (
    <>
      <Section>
        {change?.status === 'PENDING' ? (
          <Notice tone="warning" icon="hourglass-outline">
            Yêu cầu đổi {describeChange(change.change)} đang chờ duyệt (gửi{' '}
            {formatDateTime(change.submittedAt)}). Shop vẫn bán bằng thông tin cũ cho tới khi được
            duyệt.
          </Notice>
        ) : null}
        {change?.status === 'REJECTED' ? (
          <Notice tone="danger" icon="alert-circle-outline">
            Yêu cầu đổi {describeChange(change.change)} không được duyệt
            {change.rejectReason ? `: ${change.rejectReason}` : '.'}
          </Notice>
        ) : null}
        <StatusPanel
          tone="success"
          icon="checkmark-circle-outline"
          badge="Đang hoạt động"
          title={`${shop?.name ?? 'Shop của bạn'} đang hoạt động`}
          actions={
            <>
              <Button
                title="Vào Kênh người bán"
                icon="arrow-forward"
                onPress={() => router.push('/seller')}
              />
              <Button
                title="Sửa hồ sơ shop"
                variant="outline"
                onPress={() => router.push('/seller/shop-profile')}
              />
            </>
          }
        >
          <T muted>
            {app?.decidedAt ? `Duyệt ngày ${formatDate(app.decidedAt)}. ` : ''}Vào Kênh người bán để
            quản lý shop.
          </T>
        </StatusPanel>
      </Section>
      {shop ? (
        <Section title="Thông tin shop">
          <T variant="caption">Đổi tên shop hoặc tài khoản nhận tiền phải được admin duyệt lại.</T>
          <ShopSummary shop={shop} />
        </Section>
      ) : null}
    </>
  );
}

/** Shop bị admin đình chỉ (SHP-04): hàng tạm ẩn khỏi sàn, seller vẫn quản lý được hàng và voucher */
function SuspendedCard({ data }: { data: MyShop }) {
  const shop = data.shop;
  return (
    <>
      <Section>
        <StatusPanel
          tone="pending"
          icon="shield-outline"
          badge="Bị đình chỉ"
          title={`${shop?.name ?? 'Shop của bạn'} đang bị đình chỉ`}
          actions={
            <Button
              title="Vào Kênh người bán"
              icon="arrow-forward"
              onPress={() => router.push('/seller')}
            />
          }
        >
          {shop?.suspendReason ? (
            <View
              style={{ backgroundColor: colors.warningSoft, borderRadius: radius.sm, padding: 8 }}
            >
              <T>Lý do: {shop.suspendReason}</T>
            </View>
          ) : null}
          <T muted>
            Bạn vẫn sửa được sản phẩm, tồn kho và voucher trong Kênh người bán. Hàng hiện lại khi
            admin khôi phục shop.
          </T>
        </StatusPanel>
      </Section>
      {shop ? (
        <Section title="Thông tin shop">
          <ShopSummary shop={shop} />
        </Section>
      ) : null}
    </>
  );
}
