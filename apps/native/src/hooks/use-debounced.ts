import { useEffect, useState } from 'react';

/** Trì hoãn giá trị (ô tìm kiếm): ngừng gõ `ms` mili giây mới đổi */
export function useDebounced<V>(value: V, ms = 400): V {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
