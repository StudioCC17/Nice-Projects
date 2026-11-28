import type {Metadata} from 'next'
import {sanityFetch} from '@/lib/sanity'
import {HOMEPAGE_QUERY, SETTINGS_QUERY, SPLASH_SLIDES_QUERY, STUDIO_QUERY} from '@/lib/queries'
import {HomeClient} from '@/components/HomeClient'
import type {SplashSlide} from '@/components/LandingSplash'

const SANITY_CDN = 'https://cdn.sanity.io/images/'

type SlideResult = {
  images?: Array<{
    x?: number
    y?: number
    width?: number
    zIndex?: number
    url?: string
    dimensions?: {width?: number; height?: number}
  }>
}

// Only slides with real contrast in size (the largest image at least twice
// the area of the smallest), and only what the splash needs, with the CDN
// prefix dropped, to keep the page light.
const MIN_SIZE_CONTRAST = 2

function toSplashSlides(slides: SlideResult[] | null): SplashSlide[] {
  return (slides ?? [])
    .map((slide) =>
      (slide?.images ?? []).flatMap((img) => {
        const {width = 0, height = 0} = img.dimensions ?? {}
        if (!img.url || !width || !height || img.width == null) return []
        return [{
          src: img.url.replace(SANITY_CDN, ''),
          x: img.x ?? 0,
          y: img.y ?? 0,
          w: img.width,
          z: img.zIndex ?? 1,
          aspect: Math.round((width / height) * 1000) / 1000,
        }]
      }),
    )
    .filter((images) => {
      if (images.length < 2) return false
      const areas = images.map((img) => (img.w * img.w) / img.aspect)
      return Math.max(...areas) / Math.min(...areas) >= MIN_SIZE_CONTRAST
    })
}

export async function generateMetadata(): Promise<Metadata> {
  const {data: settings} = await sanityFetch({query: SETTINGS_QUERY, stega: false})
  const image = settings?.landingImages?.[0]?.asset?.url

  return {
    openGraph: image ? {images: [{url: `${image}?w=1200&h=630&fit=crop&auto=format`}]} : undefined,
  }
}

export default async function HomePage() {
  const [{data: settings}, {data: projects}, {data: studio}, {data: slides}] = await Promise.all([
    sanityFetch({query: SETTINGS_QUERY}),
    sanityFetch({query: HOMEPAGE_QUERY}),
    sanityFetch({query: STUDIO_QUERY}),
    sanityFetch({query: SPLASH_SLIDES_QUERY, stega: false}),
  ])

  return (
    <HomeClient
      settings={settings}
      projects={projects}
      studio={studio}
      splashSlides={toSplashSlides(slides as SlideResult[] | null)}
    />
  )
}
