import type {Metadata} from 'next'
import {draftMode} from 'next/headers'
import VisualEditing from './VisualEditingClient'
import {SanityLive} from '@/lib/sanity'
import {SmoothScroll} from '@/components/SmoothScroll'

import 'lenis/dist/lenis.css'
import '@/app/globals.css'

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'http://localhost:3000')

const description =
  'Nice Projects create welcoming, enjoyable, inspiring homes, workplaces, retail and hospitality spaces.'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Nice Projects',
    template: '%s — Nice Projects',
  },
  description,
  openGraph: {
    siteName: 'Nice Projects',
    type: 'website',
    description,
  },
  twitter: {
    card: 'summary_large_image',
  },
}

export default async function RootLayout({children}: {children: React.ReactNode}) {
  const dm = await draftMode()

  return (
    <html lang="en">
      <head>
        <link
          rel="preload"
          href="/fonts/nicedisplayneue.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/merivaregular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        {/* Animated elements start hidden until GSAP reveals them; without
            JavaScript, show everything. */}
        <noscript>
          <style>{`.site *, .site { opacity: 1 !important; visibility: visible !important; }`}</style>
        </noscript>
        <script dangerouslySetInnerHTML={{
          __html: `if ('scrollRestoration' in history) { history.scrollRestoration = 'manual'; } window.scrollTo(0, 0);`
        }} />
      </head>
      <body>
        {children}
        <SmoothScroll />
        <SanityLive />
        {dm.isEnabled && <VisualEditing portal />}
      </body>
    </html>
  )
}
