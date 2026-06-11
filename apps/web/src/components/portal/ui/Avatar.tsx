// Avatar — `.avatar` round chip rendering an image or up-to-2-letter initials
// derived from `name` (spec §3.4).
export interface AvatarProps {
  name?: string;
  src?: string;
  size?: number;
}

export function Avatar({ name = '', src, size = 36 }: AvatarProps) {
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {src ? (
        <img src={src} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        initials
      )}
    </span>
  );
}
