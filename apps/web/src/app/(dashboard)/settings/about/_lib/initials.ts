// Up to two initials from a free-text name: first letter of the first word +
// first letter of the last word (uppercased); a single word yields just its
// first letter; an empty name yields an empty string. Mirrors the intent of
// src/components/UserAvatar, which instead keys off a structured user object.
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = (words.at(0) ?? '').charAt(0);
  if (words.length === 1) return first.toUpperCase();
  const last = (words.at(-1) ?? '').charAt(0);
  return (first + last).toUpperCase();
}
