/**
 * Màu chủ đạo do admin đặt (ADM-06): từ một màu tính ra các sắc mà web đang dùng (index.css) và đè lên biến CSS.
 * File này không phụ thuộc React để chạy test bằng `node --test`.
 */
export const DEFAULT_PRIMARY = '#ee4d2d';

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Pha `hex` với trắng (255) hoặc đen (0), `ratio` là phần pha thêm */
function mix(hex: string, target: 0 | 255, ratio: number): string {
  return `#${channels(hex)
    .map((c) =>
      Math.round(c + (target - c) * ratio)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

export const isHexColor = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

/** Độ tương phản với chữ trắng (WCAG). Cùng công thức với marketplace (src/site/site-defaults.ts) */
export function contrastWithWhite(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** Dưới mức này chữ trắng trên nút khó đọc */
export const MIN_CONTRAST = 3;

/** Biến CSS cần đè; màu mặc định thì không đè gì (giữ đúng bảng màu đã chốt trong index.css) */
export function themeVariables(primary: string): Record<string, string> {
  const p = primary.toLowerCase();
  if (!isHexColor(p) || p === DEFAULT_PRIMARY) return {};
  const soft = mix(p, 255, 0.93);
  const deep = mix(p, 0, 0.22);
  return {
    '--color-navy': p,
    '--color-navy-600': mix(p, 255, 0.15),
    '--color-navy-800': mix(p, 255, 0.28),
    '--color-navy-900': mix(p, 0, 0.12),
    '--color-navy-950': mix(p, 0, 0.26),
    '--color-header-from': p,
    '--color-header-to': mix(p, 255, 0.12),
    '--color-champagne-50': soft,
    '--color-champagne-600': deep,
    '--primary': p,
    '--accent': soft,
    '--accent-foreground': deep,
  };
}

/** Mọi biến có thể bị đè, để gỡ khi về mặc định */
export const THEME_KEYS = Object.keys(themeVariables('#000000'));
