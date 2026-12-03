// Danh sách lý do admin sửa được (ADM-07): API GET /reasons, GET /admin/reasons của marketplace-service
import type { ReasonGroup, ReasonItem, ReasonKind, ReasonLists } from '@san/shared';

export type { ReasonGroup, ReasonItem, ReasonKind, ReasonLists };

/** GET /admin/reasons */
export interface AdminReasons {
  groups: Array<{
    key: ReasonGroup;
    label: string;
    usedBy: 'BUYER' | 'SELLER' | 'ADMIN';
    fields: Array<'hint' | 'kind'>;
  }>;
  lists: ReasonLists;
  customized: ReasonGroup[];
}
