// UUIDv7 generator — 48-bit unix-ms timestamp + 74 random bits. Sortable by
// time so the server can apply ops in a stable order without trusting the
// client clock for the ordering itself (only for the advisory authoredAt).
//
// RFC 9562 §5.7 layout:
//   timestamp_ms (48) | ver=7 (4) | rand_a (12) | var (2) | rand_b (62)

function randomByte(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint8Array(1);
    crypto.getRandomValues(buf);
    return buf[0] ?? 0;
  }
  return Math.floor(Math.random() * 256);
}

function randBytes(n: number): Uint8Array {
  const buf = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < n; i++) buf[i] = randomByte();
  }
  return buf;
}

function hex(n: number, width: number): string {
  return n.toString(16).padStart(width, '0');
}

export function uuidv7(): string {
  const ts = Date.now();
  const tsHigh = Math.floor(ts / 0x1_0000_0000); // top 16 bits of the 48-bit ms
  const tsLow = ts >>> 0;                        // low 32 bits

  const rand = randBytes(10);
  // Bytes 6-7: version 7 + 12 random bits.
  rand[0] = (0x70 | (rand[0]! & 0x0f)) & 0xff;
  // Bytes 8-9: variant 10 + 14 random bits (RFC variant).
  rand[2] = (0x80 | (rand[2]! & 0x3f)) & 0xff;

  return (
    hex(tsHigh, 4) +
    hex((tsLow >>> 16) & 0xffff, 4) +
    '-' +
    hex(tsLow & 0xffff, 4) +
    '-' +
    hex(rand[0]!, 2) +
    hex(rand[1]!, 2) +
    '-' +
    hex(rand[2]!, 2) +
    hex(rand[3]!, 2) +
    '-' +
    Array.from(rand.slice(4, 10)).map((b) => hex(b, 2)).join('')
  );
}

/** Stable per-device id, persisted in localStorage. */
export function getDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  const KEY = 'ga10-device-id';
  let id = window.localStorage.getItem(KEY);
  if (!id) {
    id = uuidv7();
    window.localStorage.setItem(KEY, id);
  }
  return id;
}
