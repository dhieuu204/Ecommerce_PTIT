import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { API, api } from '@/lib/api';
import { DEFAULT_PRIMARY, THEME_KEYS, themeVariables } from '@/lib/theme';

/** Thông tin sàn do admin đặt (GET /site, ADM-06) */
export interface SiteContents {
  brand: { name: string; logoUrl: string | null };
  contact: {
    hotline: string | null;
    email: string | null;
    address: string | null;
    hours: string | null;
    socials: Array<{ label: string; url: string }>;
  };
  footer: { columns: Array<{ title: string; items: Array<{ label: string; link: string }> }> };
  theme: { primary: string };
  /** Tên trợ lý AI và câu hỏi gợi ý (HC-01, HC-02) */
  assistant: { name: string; samples: string[]; productSamples: string[] };
}

/** Dùng trong lúc chưa tải được lần nào */
const FALLBACK: SiteContents = {
  brand: { name: 'HK Shop', logoUrl: null },
  contact: { hotline: null, email: null, address: null, hours: null, socials: [] },
  footer: { columns: [] },
  theme: { primary: DEFAULT_PRIMARY },
  assistant: { name: 'Trợ lý HK', samples: [], productSamples: [] },
};

export const SITE_KEY = ['site'] as const;
const STORE = 'hk.site';

/** Bản lần trước, để mở web lên đã đúng tên và màu, không nháy về mặc định */
function remembered(): SiteContents | undefined {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? { ...FALLBACK, ...(JSON.parse(raw) as Partial<SiteContents>) } : undefined;
  } catch {
    return undefined;
  }
}

export function useSite(): SiteContents {
  const q = useQuery({
    queryKey: SITE_KEY,
    // Máy chủ bản cũ thiếu mục mới (ví dụ assistant) thì lấy giá trị dự phòng, không vỡ trang
    queryFn: () =>
      api<Partial<SiteContents>>(`${API.market}/site`).then((site) => ({ ...FALLBACK, ...site })),
    staleTime: 5 * 60_000,
    initialData: remembered,
    // Bản nhớ lần trước luôn được tải lại
    initialDataUpdatedAt: 0,
    retry: 1,
  });
  return q.data ?? FALLBACK;
}

const baseTitle = (brand: string) => `${brand} - Sàn thương mại điện tử`;

/** Tiêu đề tab của một trang; rời trang thì về tiêu đề chung */
export function useTitle(title: string | undefined): void {
  const brand = useSite().brand.name;
  useEffect(() => {
    if (!title) return;
    document.title = `${title} | ${brand}`;
    return () => {
      document.title = baseTitle(brand);
    };
  }, [title, brand]);
}

/** Áp tên sàn lên tiêu đề tab và màu chủ đạo lên cả web */
export function SiteLoader() {
  const site = useSite();
  const { name } = site.brand;
  const { primary } = site.theme;

  useEffect(() => {
    document.title = baseTitle(name);
  }, [name]);

  useEffect(() => {
    const root = document.documentElement;
    for (const key of THEME_KEYS) root.style.removeProperty(key);
    for (const [key, value] of Object.entries(themeVariables(primary))) {
      root.style.setProperty(key, value);
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', primary);
  }, [primary]);

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(site));
    } catch {
      // Trình duyệt chặn bộ nhớ: bỏ qua, lần sau tải lại từ máy chủ
    }
  }, [site]);

  return null;
}
