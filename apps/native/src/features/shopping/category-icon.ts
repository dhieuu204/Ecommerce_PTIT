import type { IconName } from '@/components/ui';

/** Tên icon lucide của danh mục (lưu trong database) → icon Ionicons gần nhất */
const MAP: Record<string, IconName> = {
  smartphone: 'phone-portrait-outline',
  tablet: 'tablet-portrait-outline',
  laptop: 'laptop-outline',
  monitor: 'desktop-outline',
  'gamepad-2': 'game-controller-outline',
  gamepad: 'game-controller-outline',
  watch: 'watch-outline',
  headphones: 'headset-outline',
  cable: 'flash-outline',
  'book-open': 'book-outline',
  'cooking-pot': 'restaurant-outline',
  'utensils-crossed': 'restaurant-outline',
  'paw-print': 'paw-outline',
  'shopping-bag': 'bag-outline',
  camera: 'camera-outline',
  shirt: 'shirt-outline',
  home: 'home-outline',
};

export const categoryIcon = (icon: string | null): IconName =>
  (icon && MAP[icon]) || 'pricetag-outline';
