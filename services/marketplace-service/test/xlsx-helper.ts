import { crc32, inflateRawSync } from 'node:zlib';

/** Đọc lại các file trong một .xlsx theo mục lục zip (kiểm cả crc và cỡ) */
export function unzip(buf: Buffer): Record<string, string> {
  const end = buf.length - 22;
  expect(buf.readUInt32LE(end)).toBe(0x06054b50);
  let at = buf.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    expect(buf.readUInt32LE(at)).toBe(0x02014b50);
    const [crc, packed, size, nameLen] = [
      buf.readUInt32LE(at + 16),
      buf.readUInt32LE(at + 20),
      buf.readUInt32LE(at + 24),
      buf.readUInt16LE(at + 28),
    ] as const;
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const local = buf.readUInt32LE(at + 42);
    expect(buf.readUInt32LE(local)).toBe(0x04034b50);
    expect(buf.toString('utf8', local + 30, local + 30 + nameLen)).toBe(name);
    const raw = inflateRawSync(buf.subarray(local + 30 + nameLen, local + 30 + nameLen + packed));
    expect([raw.length, crc32(raw)]).toEqual([size, crc]);
    out[name] = raw.toString('utf8');
    at += 46 + nameLen;
  }
  return out;
}
