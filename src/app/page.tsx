import zlib from 'node:zlib'
import type {Metadata} from 'next'
import {sanityFetch} from '@/lib/sanity'
import {HOMEPAGE_QUERY, SETTINGS_QUERY, SPLASH_SLIDES_QUERY, STUDIO_QUERY} from '@/lib/queries'
import {HomeClient} from '@/components/HomeClient'
import type {SplashSlide} from '@/components/LandingSplash'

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
    ref?: string
    url?: string
    filename?: string
    dimensions?: {width?: number; height?: number}
  }>
}

type PoolAsset = {asset?: {_id?: string; url?: string; originalFilename?: string}}

// The same photo is sometimes uploaded separately for the pool, so a pool
// image also matches a gallery image with the same original filename
// (ignoring upload suffixes such as "-scaled" or "-1").
const sameFile = (name?: string) =>
  (name ?? '').toLowerCase().replace(/(-scaled|-\d)*\.[a-z]+$/, '')

/**
 * For each pool image that appears on a gallery slide of two or three images,
 * that exact slide, provided its images don't overlap (they share the splash
 * with the logo) and every one of them is light enough for the logo.
 */
async function poolSlides(pool: PoolAsset[] | undefined, slides: SlideResult[] | null): Promise<SplashSlide[]> {
  const found = new Set<SlideResult>()
  for (const {asset} of pool ?? []) {
    if (!asset) continue
    const slide = (slides ?? []).find((s) =>
      (s?.images ?? []).some(
        (img) => img.ref === asset._id || (!!img.filename && sameFile(img.filename) === sameFile(asset.originalFilename)),
      ),
    )
    if (slide) found.add(slide)
  }

  const result: SplashSlide[] = []
  for (const slide of found) {
    const images = (slide.images ?? []).flatMap((img) => {
      const {width = 0, height = 0} = img.dimensions ?? {}
      if (!img.url || !width || !height || img.width == null) return []
      return [{src: img.url, x: img.x ?? 0, y: img.y ?? 0, w: img.width, z: img.zIndex ?? 1, aspect: width / height}]
    })
    if (images.length < 2) continue
    // Boxes in frame widths (y is percent of the 16:10 frame's height)
    const boxes = images.map((img) => {
      const x = img.x / 100
      const y = img.y / 100 / 1.6
      const w = img.w / 100
      return {x, y, r: x + w, b: y + w / img.aspect}
    })
    const overlaps = boxes.some((p, i) => boxes.some((q, j) => j > i && p.x < q.r && q.x < p.r && p.y < q.b && q.y < p.b))
    if (overlaps) continue
    const levels = await Promise.all(images.map((img) => brightness(img.src)))
    if (Math.min(...levels) < MIN_SPLASH_BRIGHTNESS) continue
    result.push(images)
  }
  return result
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
  // The same pool HomeClient shows from
  const pool =
    settings?.landingMode === 'curated' && curatedPoolImages?.length ? curatedPoolImages : landingImages
  const splashSlides = await poolSlides(pool, slides as SlideResult[] | null)

  return (
    <HomeClient
      settings={settings && {...settings, landingImages, curatedPoolImages}}
      projects={projects}
      studio={studio}
      splashSlides={splashSlides}
    />
  )
}
