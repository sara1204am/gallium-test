// Card — `.card` surface (spec §3.4). `pad` adds `.card-pad`; `hover` adds the
// `.card-hover` lift. Clickable when `onClick` is supplied.
export interface CardProps {
  pad?: boolean;
  hover?: boolean;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

export function Card({ pad = true, hover, onClick, className = '', style, children }: CardProps) {
  const cls = ['card', pad && 'card-pad', hover && 'card-hover', className]
    .filter(Boolean)
    .join(' ');
  return (
    <div onClick={onClick} className={cls} style={style}>
      {children}
    </div>
  );
}
