// Colored-initial avatar (P3) mirroring the address-book pattern: a hashed
// background colour + up to two initials, or a photo when a presigned url is
// supplied. Size in px; the radius scales with size for the large header use.
const AVATAR_COLORS = [
  '#2563eb', '#7c3aed', '#db2777', '#0891b2', '#ea580c',
  '#16a34a', '#ca8a04', '#dc2626', '#0d9488', '#4f46e5',
];

function colorFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  // biome-ignore lint/style/noNonNullAssertion: modulo keeps the index in range
  return AVATAR_COLORS[h % AVATAR_COLORS.length]!;
}

interface BeneficiaryAvatarProps {
  name: string;
  seed?: string;
  size?: number;
  url?: string | null;
  className?: string;
}

export function BeneficiaryAvatar({ name, seed, size = 36, url, className = '' }: BeneficiaryAvatarProps) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';
  const bg = colorFor(seed ?? name);
  const radius = size >= 76 ? 20 : 999;
  return (
    <div
      className={`grid shrink-0 place-items-center overflow-hidden font-semibold text-white ${className}`}
      style={{ width: size, height: size, borderRadius: radius, background: url ? '#e2e8f0' : bg, fontSize: Math.round(size * 0.38) }}
    >
      {url ? (
        // biome-ignore lint/performance/noImgElement: presigned/external avatar URL; next/image remote config is out of scope for this slice
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        initials
      )}
    </div>
  );
}
