import type { IconName } from '@/components/ui';

/**
 * Icon danh mục cấp 1: tên lưu trong database (theo bộ icon của web) → icon Ionicons tương ứng để xem trước.
 * Danh sách tên khớp apps/web/src/components/catalog/category-icon.tsx.
 */
export const CATEGORY_ICONS: Record<string, IconName> = {
  baby: 'happy-outline',
  bike: 'bicycle-outline',
  'book-open': 'book-outline',
  cable: 'git-commit-outline',
  camera: 'camera-outline',
  car: 'car-outline',
  'cooking-pot': 'restaurant-outline',
  dumbbell: 'barbell-outline',
  gem: 'diamond-outline',
  gift: 'gift-outline',
  glasses: 'glasses-outline',
  headphones: 'headset-outline',
  house: 'home-outline',
  laptop: 'laptop-outline',
  monitor: 'desktop-outline',
  package: 'cube-outline',
  'paw-print': 'paw-outline',
  printer: 'print-outline',
  shirt: 'shirt-outline',
  'shopping-bag': 'bag-handle-outline',
  smartphone: 'phone-portrait-outline',
  sofa: 'bed-outline',
  sparkles: 'sparkles-outline',
  speaker: 'volume-high-outline',
  tablet: 'tablet-portrait-outline',
  tv: 'tv-outline',
  'utensils-crossed': 'restaurant-outline',
  watch: 'watch-outline',
};
