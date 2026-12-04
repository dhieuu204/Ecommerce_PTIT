import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Avatar, Card, Ionicons, Screen, SectionTitle, T } from '@/components/ui';
import { PERMISSION_LABELS } from '@/features/admin/labels';
import { ADMIN_MENU } from '@/features/admin/menu';
import { hasAnyPermission, useCurrentUser } from '@/lib/auth';
import { colors, radius, space, whiteAlpha } from '@/theme';

/** Trang đầu khu quản trị: người đang dùng và bộ quyền, các nhóm chức năng có quyền (dạng lưới) */
export default function AdminHome() {
  const user = useCurrentUser();
  const groups = ADMIN_MENU.filter((g) => hasAnyPermission(user?.permissions, g.any));
  return (
    <Screen>
      {user ? (
        <Card
          style={{
            backgroundColor: colors.admin,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
          }}
        >
          <Avatar name={user.fullName} size={52} />
          <View style={{ flex: 1, gap: 6 }}>
            <T variant="subtitle" color={colors.onPrimary} numberOfLines={1}>
              {user.fullName}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {user.permissions.map((p) => (
                <View
                  key={p}
                  style={{
                    backgroundColor: whiteAlpha(0.14),
                    borderRadius: radius.sm,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                  }}
                >
                  <T color={colors.onPrimary} style={{ fontSize: 11.5, fontWeight: '600' }}>
                    {PERMISSION_LABELS[p] ?? p}
                  </T>
                </View>
              ))}
            </View>
          </View>
        </Card>
      ) : null}

      {groups.map((g) => (
        <Card key={g.group} style={{ gap: space.md }}>
          <SectionTitle title={g.group} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg }}>
            {g.items.map((it) => (
              <Pressable
                key={it.title}
                onPress={() => router.push(it.href)}
                style={({ pressed }) => [
                  { width: '33.33%', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
                  pressed && { opacity: 0.6 },
                ]}
              >
                <View
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: radius.lg,
                    backgroundColor: colors.adminSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name={it.icon} size={24} color={colors.admin} />
                </View>
                <T center style={{ fontSize: 12.5 }} numberOfLines={2}>
                  {it.title}
                </T>
              </Pressable>
            ))}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
