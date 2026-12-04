/** Bộ icon Ionicons dùng trong app và kiểu tên icon */
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { Ionicons };
