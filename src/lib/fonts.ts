import { Plus_Jakarta_Sans } from 'next/font/google';

/** Assetta's one typeface, self-hosted by Next.js. Tailwind's `font-body` reads its variable. */
export const brandFont = Plus_Jakarta_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-body' });
