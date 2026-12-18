import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Geist, Geist_Mono, Caveat } from 'next/font/google';
import './globals.css';
import { PortfolioProvider } from '@/context/PortfolioContext';
import { getCachedPortfolio } from '@/lib/portfolio-cache';
import { DynamicFavicon } from '@/components/DynamicFavicon';
import { DynamicThemeStyle } from '@/components/DynamicThemeStyle';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

const caveat = Caveat({
  variable: '--font-caveat',
  subsets: ['latin'],
  weight: ['400', '700'],
});

// Reads the cached portfolio on the server and hands it to the provider, so the first HTML
// already contains the data. Only if the database is unreachable does this become a request-time
// hole - the Suspense fallback below then renders the page the old way (client-side fetch + skeletons).
async function PortfolioShell({ children }: { children: React.ReactNode }) {
  const initialData = await getCachedPortfolio();
  return (
    <PortfolioProvider initialData={initialData}>
      <DynamicFavicon />
      <DynamicThemeStyle />
      {children}
    </PortfolioProvider>
  );
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

const DEFAULT_TITLE =
  'Harshit Sharma - Full-Stack Software Engineer & Distributed Systems Developer';
const DEFAULT_DESCRIPTION =
  'Full-Stack Software Engineer specializing in scalable web applications, distributed backend microservices, and cloud architectures with Next.js, Node.js, and TypeScript.';

// Title and tab icon come from the saved portfolio on the server, so they are already in the
// HTML <head> (no client-side swap, no flash of the default Next.js icon).
export async function generateMetadata(): Promise<Metadata> {
  const hero = (await getCachedPortfolio())?.hero;
  const favicon = hero?.faviconUrl?.trim();
  const title = hero?.name
    ? `${hero.name}${hero.title ? ` - ${hero.title}` : ''}`
    : DEFAULT_TITLE;

  return {
    title,
    description: DEFAULT_DESCRIPTION,
    // One icon link only: the saved favicon, or the bundled default from /public
    icons: { icon: favicon || '/favicon.ico' },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${caveat.variable} scroll-smooth [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]`}
    >
      <body className="bg-[#FAF9F5] min-h-screen text-[#181818] antialiased selection:bg-[#FFB800] selection:text-[#1E3A2B] [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        <Suspense
          fallback={
            <PortfolioProvider>
              <DynamicFavicon />
              <DynamicThemeStyle />
              {children}
            </PortfolioProvider>
          }
        >
          <PortfolioShell>{children}</PortfolioShell>
        </Suspense>
      </body>
    </html>
  );
}
