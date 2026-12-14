import { cn } from '@/lib/utils';

type MwineWordmarkProps = {
  className?: string;
  inverted?: boolean;
};

/**
 * Crisp geometric Mwine wordmark: Signal Orange M + Navy Ink WINE (or white when inverted).
 */
export function MwineWordmark({ className, inverted = false }: MwineWordmarkProps) {
  const ink = inverted ? '#FFFFFF' : '#00144A';
  return (
    <svg
      viewBox="0 0 240 60"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Mwine"
      className={cn('h-8 w-auto', className)}
    >
      {/* Signal Orange stylized M */}
      <path
        d="M8 50V10h13.5l12.5 20.5L46.5 10H60v40H48V28.5L34 50h-.2L20 28.5V50H8z"
        fill="#F97420"
      />
      {/* W */}
      <path
        d="M70 10h12.2l6.3 25.2L95.5 10h11l7 25.2L119.8 10H132l-11.5 40h-12.3l-7.2-24.2L93.8 50H81.5L70 10z"
        fill={ink}
      />
      {/* I */}
      <path d="M139 10h12v40h-12V10z" fill={ink} />
      {/* N */}
      <path d="M160 10h11.8l16.2 22.8V10h11.8v40h-11.4l-16.6-23.4V50H160V10z" fill={ink} />
      {/* E */}
      <path d="M208 10h28v10h-16.2v5.4h14.4v9.4h-14.4V40H236v10h-28V10z" fill={ink} />
    </svg>
  );
}
