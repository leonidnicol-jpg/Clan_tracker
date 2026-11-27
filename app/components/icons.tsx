// Original line icons (24×24, stroke = currentColor). Decorative by default.
import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { title?: string };

function Icon({ title, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      focusable="false"
      {...rest}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export const SwordsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 4l10.5 10.5M20 4L9.5 14.5" />
    <path d="M12 17l5-5M7 12l5 5" />
    <path d="M14.5 14.5L19 19M9.5 14.5L5 19" />
  </Icon>
);

export const ShieldIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3l7 3v5c0 4.6-3 8.2-7 10-4-1.8-7-5.4-7-10V6z" />
    <path d="M12 3v18M5.2 10h13.6" />
  </Icon>
);

export const StarIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
  </Icon>
);

export const CoinIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5l3 4.5-3 4.5-3-4.5z" />
  </Icon>
);

export const UsersIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19.5c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5" />
    <path d="M15.5 5.2a3 3 0 010 5.6M17.5 14.8c1.7.6 2.7 2.2 3 4.7" />
  </Icon>
);

export const ScrollIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 4h11a2 2 0 012 2v1h-4" />
    <path d="M16 6v12a2 2 0 01-2 2H6a2 2 0 01-2-2v-1h10" />
    <path d="M7 4a2 2 0 00-2 2v11M9 9h4M9 13h4" />
  </Icon>
);

export const CastleIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 21V9h3v2h2V9h6v2h2V9h3v12z" />
    <path d="M10 21v-4a2 2 0 014 0v4" />
    <path d="M12 9V3l4 1.5-4 1.5" />
  </Icon>
);

export const FlameIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.8-8.3.9 1.8 1.2 3.1 1 4.5 1.7-1.2 2.8-3.6 2.6-7 3.5 2.4 5.6 6.2 5.6 10.4 0 3.8-2.6 6.6-6.5 6.6z" />
  </Icon>
);

export const TrophyIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 4h10v5a5 5 0 01-10 0z" />
    <path d="M7 6H4v1.5A3.5 3.5 0 007.3 11M17 6h3v1.5a3.5 3.5 0 01-3.3 3.5" />
    <path d="M12 14v3M8.5 20.5h7l-1-3.5h-5z" />
  </Icon>
);

export const ClockIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Icon>
);

export const MapPinIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.3" />
  </Icon>
);

export const JoinIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 8v8M8 12h8" />
  </Icon>
);

export const LeaveIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8 12h8" />
  </Icon>
);

export const SearchIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </Icon>
);

export const DownloadIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" />
    <path d="M4.5 16.5v2.5h15v-2.5" />
  </Icon>
);

export const AxeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14 10L4 20" />
    <path d="M12.5 5.5c2.5-2.5 6.5-2.6 8 .2-1 .2-2.3 1-3 2-.9 1.2-1 2.6-.5 3.8-2.8-.3-4.6-1.6-6-3.5z" />
  </Icon>
);

export const ChevronIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M9 6l6 6-6 6" />
  </Icon>
);

export const BackIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M15 6l-6 6 6 6" />
  </Icon>
);

/** Solid five-point star, for star ratings. */
export function SolidStar({ filled, className }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden focusable="false" className={className}>
      <path
        d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"
        fill={filled ? "var(--star-fill)" : "var(--star-empty)"}
        stroke="var(--star-stroke)"
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </svg>
  );
}
