import { initialsFor } from '../_lib/initials';
import type { TeamMember } from '../team';

export function TeamMemberCard({ member }: { member: TeamMember }) {
  const initials = initialsFor(member.name);

  return (
    <div className="flex items-center gap-3 rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface)] p-4">
      {member.avatarUrl ? (
        // biome-ignore lint/performance/noImgElement: team avatars are arbitrary external URLs, not optimizable build assets.
        <img
          src={member.avatarUrl}
          alt={member.name}
          className="h-10 w-10 shrink-0 rounded-full object-cover"
        />
      ) : (
        <div className="flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full bg-[var(--g-primary)] font-semibold text-[var(--g-on-primary)]">
          {initials}
        </div>
      )}

      <div className="min-w-0">
        <div className="truncate font-semibold text-[var(--g-text)]">{member.name}</div>
        <div className="truncate text-sm text-[var(--g-muted)]">{member.role}</div>

        {(member.github || member.email) && (
          <div className="mt-1 flex items-center gap-3">
            {member.github && (
              <a
                href={`https://github.com/${member.github}`}
                target="_blank"
                rel="noreferrer noopener"
                className="text-[var(--g-muted)] hover:text-[var(--g-primary)]"
              >
                <i className="pi pi-github" aria-hidden="true" />
                <span className="sr-only">{`${member.name} · GitHub`}</span>
              </a>
            )}
            {member.email && (
              <a
                href={`mailto:${member.email}`}
                className="text-[var(--g-muted)] hover:text-[var(--g-primary)]"
              >
                <i className="pi pi-envelope" aria-hidden="true" />
                <span className="sr-only">{member.email}</span>
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
