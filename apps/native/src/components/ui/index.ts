/**
 * Bộ component giao diện dùng chung cho cả 3 khu (mua hàng, Kênh người bán, quản trị).
 * Màn hình nào cũng nên dựng từ các khối này để app trông thống nhất. Import qua '@/components/ui'.
 */
export { Ionicons, type IconName } from './icons';
export { notify, notifyError, confirm, ConfirmHost } from './feedback';
export { withFont, Text, TextInput, T, Price } from './text';
export { GradientView } from './gradient';
export {
  Screen,
  Card,
  Section,
  SectionTitle,
  Row,
  Divider,
  ListRow,
  MenuGroup,
  InfoRow,
  MoneyRow,
} from './layout';
export { Button, IconButton, CountBadge, Field, QtyStepper, Tabs, Chip } from './controls';
export { Sheet, PromptSheet, SelectField } from './sheets';
export { type Tone, Badge, Loading, ErrorState, EmptyState, QueryView, StatTile } from './status';
export { Img, Avatar } from './image';
