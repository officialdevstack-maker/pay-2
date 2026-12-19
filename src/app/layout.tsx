import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { Inter } from 'next/font/google';
import { parseTheme, THEME_COOKIE } from '@/config/theme';
import { ServiceWorkerRegister } from '@/components/shell/service-worker-register';
import { env } from '@/env';

const description = 'Pay with your Spurs Wallet at Spurs products and approved merchants.';

export const metadata: Metadata = {
  metadataBase: new URL(env.APP_URL),
  applicationName: 'Spurs Pay',
  title: { default: 'Spurs Pay', template: '%s · Spurs Pay' },
  description,
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: {
    type: 'website',
    siteName: 'Spurs Pay',
    title: 'Spurs Pay',
    description,
    locale: 'en_NG',
  },
  twitter: { card: 'summary', title: 'Spurs Pay', description },
  icons: { apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Spurs Pay', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f7fa' },
    { media: '(prefers-color-scheme: dark)', color: '#09111e' },
  ],
};

const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-inter',
  display: 'swap',
});

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en-NG" className={inter.variable} data-theme={theme === 'system' ? undefined : theme}>
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
