import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Hanken_Grotesk } from 'next/font/google';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { InsightsProviders } from './InsightsProviders';
import './insights.css';

// Kangentic's display and plate faces. Its body face, Switzer, may not be redistributed, which a
// public repository would do, so Hanken Grotesk stands in: the closest open one.
const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: '700',
  display: 'swap',
  variable: '--font-display',
});
const body = Hanken_Grotesk({ subsets: ['latin'], display: 'swap', variable: '--font-body' });
const plate = localFont({
  src: './fonts/DepartureMono-Regular.woff2',
  display: 'swap',
  variable: '--font-plate',
});

const basePath = process.env.basePath || '';

// Sets the theme before the first paint, so a dark page never flashes white. The key is the one
// Umami's own pages store their theme under, so the two always agree.
const themeScript = `try{document.documentElement.dataset.theme=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{}`;

export const metadata: Metadata = {
  title: { template: '%s | Kangentic analytics', default: 'Kangentic analytics' },
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: `${basePath}/favicon.ico` },
      { url: `${basePath}/favicon-32x32.png`, sizes: '32x32', type: 'image/png' },
    ],
    apple: `${basePath}/apple-touch-icon.png`,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fdfbf7' },
    { media: '(prefers-color-scheme: dark)', color: '#1d1915' },
  ],
};

/**
 * The dashboard's root layout, separate from UmamiRootLayout so that its pages load only what they
 * use. Importing @umami/react-zen, chart.js or anything from src/components here, even one hook,
 * brings back the megabyte of JavaScript this split removed.
 */
export default function InsightsLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${plate.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script>{themeScript}</script>
      </head>
      <body>
        <InsightsProviders>{children}</InsightsProviders>
      </body>
    </html>
  );
}
