/**
 * UUIDv7 made on the device, so records created offline never collide and sort by time.
 * `random` must fill the array with cryptographically secure bytes (Crypto.getRandomValues).
 */
export function uuidv7(random: (bytes: Uint8Array) => Uint8Array, nowMs: number = Date.now()): string {
  const b = random(new Uint8Array(16));
  const ts = BigInt(nowMs);
  for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6]! & 0x0f) | 0x70; // version 7
  b[8] = (b[8]! & 0x3f) | 0x80; // variant 10
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
