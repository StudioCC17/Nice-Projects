'use client'

import {useCallback} from 'react'
import {gsap} from '@/lib/motion'
import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {urlFor} from '@/lib/sanity-image'
import styles from './ProjectList.module.css'

interface PositionedImage {
  _key: string
  image: {
    asset: {
      _id: string
      url: string
      metadata?: {
        dimensions?: {
          width: number
          height: number
        }
      }
    }
  }
  alt?: string
  x: number
  y: number
  width: number
  zIndex: number
}

interface FeaturedImages {
  primaryImage: number
  primaryImageKey?: string
  images: PositionedImage[]
}

interface Project {
  _id: string
  title: string
  slug: string
  featuredImages?: FeaturedImages
}

// Plays the homepage's exit and resolves when it's done; false if a
// navigation is already under way.
type OnNavigate = () => Promise<void> | false

interface ProjectListProps {
  projects: Project[]
  onNavigate?: OnNavigate
}

export function ProjectList({projects, onNavigate}: ProjectListProps) {
  if (!projects?.length) return null

  return (
    <div className={styles.projectsList} data-project-list>
      {projects.map((project, index) => (
        <ProjectSection
          key={project._id}
          project={project}
          onNavigate={onNavigate}
          eager={index === 0}
        />
      ))}
    </div>
  )
}

const CANVAS_ASPECT = 16 / 10
// Room for the project title under its image
const TITLE_ALLOWANCE = '28px'

/**
 * Each row is drawn on a 16:10 canvas, but its images rarely fill it top to
 * bottom (and some hang past it). The margins trim the row to exactly its
 * images, plus the project title under the primary one, without moving any
 * image, so every row sits the same distance from the next (set by the
 * section padding).
 */
function trimRow(images: PositionedImage[], primaryIndex: number): React.CSSProperties {
  // In % of the canvas width, which is what CSS margins are measured against
  const pct = (canvasHeightPct: number) => (canvasHeightPct / CANVAS_ASPECT).toFixed(3) + '%'
  let top = Infinity
  let bottom = -Infinity
  let primaryBottom = -Infinity
  images.forEach((img, index) => {
    const dims = img.image.asset.metadata?.dimensions
    const imgAspect = dims && dims.height > 0 ? dims.width / dims.height : 1
    const imgBottom = img.y + (img.width * CANVAS_ASPECT) / imgAspect
    top = Math.min(top, img.y)
    if (index === primaryIndex) primaryBottom = imgBottom
    else bottom = Math.max(bottom, imgBottom)
  })
  const lowest =
    bottom === -Infinity
      ? `${pct(primaryBottom)} + ${TITLE_ALLOWANCE}`
      : `max(${pct(primaryBottom)} + ${TITLE_ALLOWANCE}, ${pct(bottom)})`
  return {
    marginTop: `${pct(-top)}`,
    marginBottom: `calc(${lowest} - ${pct(100)})`,
  }
}

/**
 * The image the project title sits beneath. Prefers the image's key (stable
 * when images are reordered in the Studio) and falls back to the older
 * index-based field for documents saved before the key existed.
 */
function getPrimaryIndex(featuredImages: FeaturedImages): number {
  if (featuredImages.primaryImageKey) {
    const index = featuredImages.images.findIndex(
      (img) => img._key === featuredImages.primaryImageKey,
    )
    if (index !== -1) return index
  }
  return featuredImages.primaryImage ?? 0
}

function ProjectSection({
  project,
  onNavigate,
  eager,
}: {
  project: Project
  onNavigate?: OnNavigate
  eager: boolean
}) {
  const router = useRouter()
  const {featuredImages, title, slug} = project

  if (!featuredImages?.images?.length) return null

  const primaryIndex = getPrimaryIndex(featuredImages)
  const href = `/projects/${slug}`

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Let cmd/ctrl/shift/middle-click open a new tab or window as normal.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    // Remember which project was clicked and where it sat on screen, so the
    // homepage can put it back in the same spot (the splash isn't shown on
    // return, so a raw scrollY would be off by its height).
    const section = e.currentTarget.closest('section')
    const top = section ? section.getBoundingClientRect().top : 0
    const exit = onNavigate ? onNavigate() : Promise.resolve()
    if (exit === false) return
    sessionStorage.setItem('scrollPosition', JSON.stringify({slug, top}))
    router.prefetch(href)
    exit.then(() => router.push(href))
  }

  return (
    <section className={styles.project} data-project={slug}>
      <Link href={href} className={styles.projectLink} onClick={handleClick} aria-label={title}>
        <div className={styles.canvas} style={trimRow(featuredImages.images, primaryIndex)}>
          {featuredImages.images.map((img, index) => (
            <ProjectImage
              key={img._key}
              img={img}
              title={title}
              isPrimary={index === primaryIndex}
              variant="canvas"
              eager={eager}
            />
          ))}
        </div>

        <div className={styles.mobileStack}>
          {featuredImages.images.map((img, index) => (
            <ProjectImage
              key={img._key}
              img={img}
              title={title}
              isPrimary={index === 0}
              variant="mobile"
              eager={eager}
            />
          ))}
        </div>
      </Link>
    </section>
  )
}

function ProjectImage({
  img,
  title,
  isPrimary,
  variant,
  eager,
}: {
  img: PositionedImage
  title: string
  isPrimary: boolean
  variant: 'canvas' | 'mobile'
  eager: boolean
}) {
  const dims = img.image.asset.metadata?.dimensions
  const aspectRatio = dims && dims.height > 0 ? `${dims.width} / ${dims.height}` : undefined

  // Fade each image in only once it has decoded, so it never appears
  // half-drawn. Images start at opacity 0 in CSS.
  const reveal = useCallback((el: HTMLImageElement) => {
    if (el.dataset.revealed) return
    el.dataset.revealed = 'true'
    el.decode()
      .catch(() => {})
      .then(() => {
        // Coming back from a project, HomeClient brings the images in view
        // in itself, one after another.
        if (!el.dataset.sequenced) gsap.to(el, {autoAlpha: 1, duration: 0.4})
      })
  }, [])

  const handleRef = useCallback(
    (el: HTMLImageElement | null) => {
      if (el?.complete && el.naturalWidth > 0) reveal(el)
    },
    [reveal],
  )

  const handleLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => reveal(e.currentTarget),
    [reveal],
  )

  const wrapperStyle =
    variant === 'canvas'
      ? {
          left: `${img.x}%`,
          top: `${img.y}%`,
          width: `${img.width}%`,
          zIndex: img.zIndex,
          aspectRatio,
        }
      : undefined

  const imgClassName = styles.image
  const imgStyle = aspectRatio ? {aspectRatio} : undefined

  // Serve a size that matches how wide the image is drawn: on the canvas
  // that's its width % of the viewport; in the mobile stack it's near full width.
  const widths = [400, 800, 1200, 1600, 2000]
  const imgProps = {
    src: urlFor(img.image).width(variant === 'canvas' ? 1200 : 800).auto('format').url(),
    srcSet: widths
      .map((w) => `${urlFor(img.image).width(w).auto('format').url()} ${w}w`)
      .join(', '),
    sizes: variant === 'canvas' ? `${Math.ceil(img.width)}vw` : '95vw',
    width: dims?.width,
    height: dims?.height,
    loading: eager ? ('eager' as const) : ('lazy' as const),
    decoding: 'async' as const,
  }

  if (variant === 'canvas') {
    return (
      <div className={styles.imageWrapper} style={wrapperStyle}>
        <img
          ref={handleRef}
          {...imgProps}
          alt={img.alt ?? ''}
          className={imgClassName}
          onLoad={handleLoad}
          style={imgStyle}
        />
        {isPrimary && title && (
          <span className={styles.projectTitle}>
            {title}
            <span className={styles.arrow}>↗</span>
          </span>
        )}
      </div>
    )
  }

  return (
    <div>
      <img
        ref={handleRef}
        {...imgProps}
        alt={img.alt ?? ''}
        className={imgClassName}
        onLoad={handleLoad}
        style={imgStyle}
      />
      {isPrimary && title && (
        <span className={styles.projectTitle}>
          {title}
          <span className={styles.arrow}>↗</span>
        </span>
      )}
    </div>
  )
}