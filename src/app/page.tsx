import zlib from 'node:zlib'
import type {Metadata} from 'next'
import {sanityFetch} from '@/lib/sanity'
import {HOMEPAGE_QUERY, SETTINGS_QUERY, SPLASH_SLIDES_QUERY, STUDIO_QUERY} from '@/lib/queries'
import {HomeClient} from '@/components/HomeClient'
import type {SplashLayout} from '@/components/LandingSplash'

// Images darker than this (average luminance, 0–255) make the logo hard to
// read on the splash, so they're left out of it.
const MIN_SPLASH_BRIGHTNESS = 90

/** Average brightness of an image: Sanity shrinks it to one pixel, which is
 *  read straight from the PNG (its first row is unfiltered). Image URLs are
 *  content-addressed, so the result is cached for good. */
async function brightness(url: string): Promise<number> {
  try {
    const res = await fetch(`${url}?w=1&h=1&fit=scale&fm=png`, {cache: 'force-cache'})
    const png = Buffer.from(await res.arrayBuffer())
    let colourType = 2
    const idat: Buffer[] = []
    for (let off = 8; off < png.length; ) {
      const len = png.readUInt32BE(off)
      const type = png.toString('ascii', off + 4, off + 8)
      const data = png.subarray(off + 8, off + 8 + len)
      if (type === 'IHDR') colourType = data[9]
      if (type === 'IDAT') idat.push(data)
      off += 12 + len
    }
    const px = zlib.inflateSync(Buffer.concat(idat)).subarray(1)
    const grey = colourType === 0 || colourType === 4
    const [r, g, b] = grey ? [px[0], px[0], px[0]] : [px[0], px[1], px[2]]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  } catch {
    return 255 // unknown: keep the image
  }
}

type PoolImage = {asset?: {url?: string}}

async function brightOnly<T extends PoolImage>(images: T[] | null | undefined): Promise<T[] | undefined> {
  if (!images) return undefined
  const levels = await Promise.all(images.map((img) => (img.asset?.url ? brightness(img.asset.url) : 255)))
  const bright = images.filter((_, i) => levels[i] >= MIN_SPLASH_BRIGHTNESS)
  // Never leave the splash without images.
  return bright.length ? bright : images
}

type SlideResult = {
  images?: Array<{
    x?: number
    y?: number
    width?: number
    zIndex?: number
    dimensions?: {width?: number; height?: number}
  }>
}

// Layouts of gallery slides with real contrast in size (the largest image at
// least twice the area of the smallest). The splash fills them with pool
// images, so only positions, sizes and shapes are sent.
const MIN_SIZE_CONTRAST = 2

function toSplashLayouts(slides: SlideResult[] | null): SplashLayout[] {
  return (slides ?? [])
    .map((slide) =>
      (slide?.images ?? []).flatMap((img) => {
        const {width = 0, height = 0} = img.dimensions ?? {}
        if (!width || !height || img.width == null) return []
        return [{
          x: img.x ?? 0,
          y: img.y ?? 0,
          w: img.width,
          z: img.zIndex ?? 1,
          aspect: Math.round((width / height) * 1000) / 1000,
        }]
      }),
    )
    .filter((slots) => {
      if (slots.length < 2) return false
      const areas = slots.map((slot) => (slot.w * slot.w) / slot.aspect)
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

  const [landingImages, curatedPoolImages] = await Promise.all([
    brightOnly(settings?.landingImages),
    brightOnly(settings?.curatedPoolImages),
  ])

  return (
    <HomeClient
      settings={settings && {...settings, landingImages, curatedPoolImages}}
      projects={projects}
      studio={studio}
      splashLayouts={toSplashLayouts(slides as SlideResult[] | null)}
    />
  )
}
