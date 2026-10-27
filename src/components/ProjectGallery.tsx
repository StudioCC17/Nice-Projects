'use client'

import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {gsap, useGSAP} from '@/lib/motion'
import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {PortableText} from '@portabletext/react'
import {urlFor} from '@/lib/sanity-image'
import styles from './ProjectGallery.module.css'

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

interface GallerySlide {
  _key: string
  images: PositionedImage[]
}

interface PressItem {
  _key: string
  publication: string
  url?: string
  fileUrl?: string
}

interface Project {
  _id: string
  title: string
  slug: string
  description?: any[]
  photographer?: string
  press?: PressItem[]
  gallery?: GallerySlide[]
}

interface NextProject {
  title: string
  slug: string
}

interface ProjectGalleryProps {
  project: Project
  nextProject: NextProject | null
}

/**
 * A single navigable view in the gallery.
 *
 * On desktop this is one slide (all of its positioned images, exactly as
 * authored). On mobile each image becomes its own view, so navigation moves
 * image-by-image and one image is shown, centered, per screen. Desktop and
 * mobile share the same navigation, counter and preload logic by operating
 * over this list rather than over slides directly.
 */
interface SlideView {
  key: string
  images: PositionedImage[]
}

// GSAP timings, in seconds
const FADE_OUT = 0.2
const FADE_IN = 0.35
const FADE_STAGGER = 0.28
const UI_FADE = 0.3

/**
 * The shape of the canvas slides are composed on in the Studio. Image x, y
 * and width are percentages of this frame; image heights follow from each
 * image's own aspect ratio.
 */
const AUTHORED_ASPECT = 16 / 10

interface FittedSlide {
  /** Width / height of the box that holds the whole composition */
  aspect: number
  items: {left: number; top: number; width: number}[]
}

/**
 * Works out the smallest box that contains both the authored frame and
 * every image in the slide (an image can be placed hanging off the frame),
 * and re-expresses each image's position as a percentage of that box. The
 * box is then scaled in CSS to fit inside the window's safe area, so no
 * image ever runs off an edge, whatever the window's shape.
 */
function fitSlide(images: PositionedImage[]): FittedSlide {
  let minX = 0
  let minY = 0
  let maxX = 100
  let maxY = 100
  const boxes = images.map((img) => {
    const dims = img.image.asset.metadata?.dimensions
    const imgAspect = dims && dims.height > 0 ? dims.width / dims.height : 1
    // Height as a % of the frame's height
    const height = (img.width * AUTHORED_ASPECT) / imgAspect
    minX = Math.min(minX, img.x)
    minY = Math.min(minY, img.y)
    maxX = Math.max(maxX, img.x + img.width)
    maxY = Math.max(maxY, img.y + height)
    return img
  })
  const spanX = maxX - minX
  const spanY = maxY - minY
  return {
    aspect: (AUTHORED_ASPECT * spanX) / spanY,
    items: boxes.map((img) => ({
      left: ((img.x - minX) / spanX) * 100,
      top: ((img.y - minY) / spanY) * 100,
      width: (img.width / spanX) * 100,
    })),
  }
}

/** Resolves once every image in `container` has loaded and decoded (or after `timeout` ms). */
function imagesReady(container: HTMLElement | null, timeout = 2000): Promise<void> {
  if (!container) return Promise.resolve()
  const images = Array.from(container.querySelectorAll('img'))
  const ready = images.map((img) => {
    const loaded = img.complete
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), {once: true})
          img.addEventListener('error', () => resolve(), {once: true})
        })
    return loaded.then(() => img.decode().catch(() => {}))
  })
  return Promise.race([
    Promise.all(ready).then(() => {}),
    new Promise<void>((resolve) => setTimeout(resolve, timeout)),
  ])
}

/** Fades an element in or out with GSAP whenever `visible` changes. */
function useFade(
  ref: React.RefObject<HTMLElement | null>,
  visible: boolean,
  duration = UI_FADE,
) {
  useGSAP(
    () => {
      gsap.to(ref.current, {autoAlpha: visible ? 1 : 0, duration})
    },
    {dependencies: [visible]},
  )
}

/**
 * PressCredits
 *
 * Renders the "Press:" line for a project. Each credit links to its
 * Article URL if present, otherwise to an uploaded PDF (fileUrl), and
 * falls back to plain text when neither is set. Shared between the
 * bottom bar and the mobile info overlay so the link logic lives once.
 */
function PressCredits({press, className}: {press: PressItem[]; className: string}) {
  return (
    <div className={className}>
      <span className={styles.pressLabel}></span>
      {press.map((item, index) => {
        const href = item.url ?? item.fileUrl
        return (
          <span key={item._key}>
            {href ? (
              <a href={href} target="_blank" rel="noopener noreferrer" className={styles.pressLink}>{item.publication}</a>
            ) : (
              <span className={styles.pressItem}>{item.publication}</span>
            )}
            {index < press.length - 1 && (
              <span className={styles.pressDivider}> / </span>
            )}
          </span>
        )
      })}
    </div>
  )
}

export function ProjectGallery({project, nextProject}: ProjectGalleryProps) {
  const router = useRouter()
  const {title, gallery, description, photographer, press} = project
  const slides = gallery ?? []

  // null until the viewport has been measured in the browser, so nothing
  // animates on a guess and then corrects itself.
  const [mode, setMode] = useState<'desktop' | 'mobile' | null>(null)
  const isMobile = mode === 'mobile'

  // targetSlide changes as soon as the visitor navigates; currentSlide
  // changes once the outgoing images have faded.
  const [currentSlide, setCurrentSlide] = useState(0)
  const [targetSlide, setTargetSlide] = useState(0)
  const [showTitle, setShowTitle] = useState(true)
  const [showNav, setShowNav] = useState(false)
  const [descReady, setDescReady] = useState(false)
  const [showInfoOverlay, setShowInfoOverlay] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLDivElement>(null)
  const topBarRef = useRef<HTMLElement>(null)
  const bottomBarRef = useRef<HTMLElement>(null)
  const descRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const mobileRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)

  const isBusy = useRef(false)
  const isExiting = useRef(false)
  const hasNavigated = useRef(false)

  // Desktop: one view per slide (identical grouping to the source data).
  // Mobile: one view per image, so each screen shows a single centered image.
  const slideViews = useMemo<SlideView[]>(() => {
    if (isMobile) {
      return slides.flatMap((slide) =>
        slide.images.map((image) => ({
          key: `${slide._key}-${image._key}`,
          images: [image],
        })),
      )
    }
    return slides.map((slide) => ({key: slide._key, images: slide.images}))
  }, [slides, isMobile])

  const totalViews = slideViews.length
  const activeSlide = slideViews[currentSlide] ?? slideViews[0]
  const fitted = useMemo(() => (activeSlide ? fitSlide(activeSlide.images) : null), [activeSlide])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)')
    const update = () => {
      setMode(mq.matches ? 'mobile' : 'desktop')
      // Slide numbering differs between the two layouts, so start over.
      setCurrentSlide(0)
      setTargetSlide(0)
    }
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  // ── Entrance ───────────────────────────────────────────────
  useGSAP(() => {
    gsap.to(rootRef.current, {autoAlpha: 1, duration: UI_FADE})
  })

  // Top bar, description and (on mobile) the bottom bar wait for the title
  // splash on the first view; the title hides itself after 2s on mobile.
  useEffect(() => {
    if (!mode) return
    const delay = isMobile ? 2500 : 1000
    const timers = [
      setTimeout(() => setShowNav(true), isMobile ? delay : 0),
      setTimeout(() => setDescReady(true), delay),
    ]
    if (isMobile) timers.push(setTimeout(() => setShowTitle(false), 2000))
    return () => timers.forEach(clearTimeout)
  }, [mode, isMobile])

  const topBarHidden = !isMobile && targetSlide === 0
  useFade(titleRef, showTitle && !!mode, 0.25)
  useFade(topBarRef, showNav && !topBarHidden)
  useFade(bottomBarRef, mode === 'desktop' || showNav)
  useFade(descRef, targetSlide === 0 && descReady, FADE_OUT)

  // ── Slide images ───────────────────────────────────────────
  // Runs after each slide change has rendered (before paint): the new
  // images start hidden, wait until they've decoded so they never appear
  // half-drawn, then fade in one after another.
  useGSAP(
    (_, contextSafe) => {
      if (!mode) return
      const container = isMobile ? mobileRef.current : stageRef.current
      const items = gsap.utils.toArray<HTMLElement>('[data-slide-item]', container)
      gsap.set(items, {autoAlpha: 0})

      // The very first view waits for the title splash.
      const firstDelay = hasNavigated.current ? 0.05 : isMobile ? 2.5 : 1
      const started = performance.now()
      let cancelled = false

      const reveal = contextSafe!(() => {
        if (cancelled) return
        const elapsed = (performance.now() - started) / 1000
        gsap.to(items, {
          autoAlpha: 1,
          duration: FADE_IN,
          stagger: FADE_STAGGER,
          delay: Math.max(0, firstDelay - elapsed),
          onComplete: () => {
            isBusy.current = false
          },
        })
      })
      imagesReady(container).then(reveal)

      return () => {
        cancelled = true
      }
    },
    {dependencies: [currentSlide, mode, activeSlide?.key]},
  )

  const transitionToSlide = useCallback(
    (nextIndex: number) => {
      if (isBusy.current || isExiting.current || totalViews < 2) return
      isBusy.current = true
      hasNavigated.current = true
      setShowTitle(false)
      setTargetSlide(nextIndex)

      const container = isMobile ? mobileRef.current : stageRef.current
      const items = gsap.utils.toArray<HTMLElement>('[data-slide-item]', container)
      gsap.to(items, {
        autoAlpha: 0,
        duration: FADE_OUT,
        onComplete: () => setCurrentSlide(nextIndex),
      })
    },
    [isMobile, totalViews],
  )

  const goToNext = useCallback(() => {
    transitionToSlide(currentSlide < totalViews - 1 ? currentSlide + 1 : 0)
  }, [currentSlide, totalViews, transitionToSlide])

  const goToPrev = useCallback(() => {
    transitionToSlide(currentSlide > 0 ? currentSlide - 1 : totalViews - 1)
  }, [currentSlide, totalViews, transitionToSlide])

  const exitGallery = useCallback(
    (destination: string) => {
      if (isExiting.current) return
      isExiting.current = true
      gsap.to(rootRef.current, {
        autoAlpha: 0,
        duration: UI_FADE,
        // Going home: the homepage restores its own scroll position, so stop
        // Next.js from jumping to the top first.
        onComplete: () =>
          router.push(destination, destination === '/' ? {scroll: false} : undefined),
      })
    },
    [router],
  )

  // ── Info overlay (mobile) ─────────────────────────────────
  useGSAP(
    () => {
      if (showInfoOverlay) {
        gsap.fromTo(overlayRef.current, {autoAlpha: 0}, {autoAlpha: 1, duration: 0.25})
      }
    },
    {dependencies: [showInfoOverlay]},
  )

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showInfoOverlay) {
        if (e.key === 'Escape') setShowInfoOverlay(false)
        return
      }
      // Space on a focused button should press that button, not advance.
      if (e.key === ' ' && (e.target as HTMLElement).closest('button, a')) return
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault()
        goToNext()
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goToPrev()
      }
      if (e.key === 'Escape') {
        exitGallery('/')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [goToNext, goToPrev, exitGallery, showInfoOverlay])

  // Preload the next view so it's ready by the time the visitor gets there.
  useEffect(() => {
    const nextIndex = currentSlide + 1
    if (nextIndex >= totalViews) return

    const nextSlide = slideViews[nextIndex]
    if (!nextSlide?.images) return

    nextSlide.images.forEach((img) => {
      if (img.image?.asset) {
        const desktop = new Image()
        desktop.src = urlFor(img.image).width(1400).auto('format').url()
        const mobile = new Image()
        mobile.src = urlFor(img.image).width(800).auto('format').url()
      }
    })
  }, [currentSlide, totalViews, slideViews])

  if (totalViews === 0) {
    return (
      <div className={styles.empty}>
        <p>No gallery slides yet.</p>
        <Link href="/">Back to work</Link>
      </div>
    )
  }

  const hasInfo = (description && description.length > 0) || (press && press.length > 0)

  return (
    <div ref={rootRef} className={`site ${styles.gallery}`}>
      {/* ── Top Bar ─────────────────────────────────────────── */}
      <header ref={topBarRef} className={styles.topBar}>
        <div className={styles.topBarTitle}>
          <span className={styles.titleText}>{title}</span>
        </div>
        <div className={styles.topBarRight}>
          {!isMobile && nextProject && (
            <button onClick={() => exitGallery(`/projects/${nextProject.slug}`)} className={styles.topBarLink}>Next Project</button>
          )}
          <button onClick={() => exitGallery('/')} className={styles.topBarLink}>Close</button>
        </div>
      </header>

      {/* ── Slide Area ──────────────────────────────────────── */}
      <div className={styles.slideArea}>
        <div ref={titleRef} className={styles.titleSplash}>
          <h3 className={styles.titleSplashText}>{title}</h3>
        </div>

        <button
          type="button"
          aria-label="Previous image"
          data-cursor="arrow"
          className={`${styles.cursorZone} ${styles.cursorLeft}`}
          onClick={goToPrev}
        />
        <button
          type="button"
          aria-label="Next image"
          data-cursor="arrow"
          className={`${styles.cursorZone} ${styles.cursorRight}`}
          onClick={goToNext}
        />

        {activeSlide && fitted && (
          <>
            <div className={styles.slideCanvas}>
              <div
                ref={stageRef}
                className={styles.slideStage}
                style={{'--stage-aspect': fitted.aspect} as React.CSSProperties}
              >
                {activeSlide.images.map((img, imgIndex) => (
                  <div
                    key={`${activeSlide.key}-${img._key}`}
                    data-slide-item
                    className={styles.slideImageWrapper}
                    style={{
                      left: `${fitted.items[imgIndex].left}%`,
                      top: `${fitted.items[imgIndex].top}%`,
                      width: `${fitted.items[imgIndex].width}%`,
                      zIndex: img.zIndex,
                    }}
                  >
                    <img
                      src={urlFor(img.image).width(1400).auto('format').url()}
                      alt={img.alt ?? title}
                      className={styles.slideImage}
                    />
                    {currentSlide === 0 && imgIndex === 0 && photographer && (
                      <p className={styles.photoCredit}>Photography by {photographer}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div ref={mobileRef} className={styles.slideMobile}>
              {activeSlide.images.map((img, imgIndex) => (
                <div
                  key={`${activeSlide.key}-${img._key}`}
                  data-slide-item
                  className={styles.slideMobileItem}
                >
                  <img
                    src={urlFor(img.image).width(800).auto('format').url()}
                    alt={img.alt ?? title}
                    className={styles.slideImage}
                  />
                  {currentSlide === 0 && imgIndex === 0 && photographer && (
                    <p className={styles.photoCredit}>Photography by {photographer}</p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* ── Bottom Bar ──────────────────────────────────────── */}
      <footer ref={bottomBarRef} className={styles.bottomBar}>
        <div ref={descRef} className={styles.descriptionArea}>
          {description && (
            <div className={styles.description}>
              <PortableText value={description} />
            </div>
          )}
          {press && press.length > 0 && (
            <PressCredits press={press} className={styles.press} />
          )}
        </div>

        {isMobile && (
          <div className={styles.mobileBottomLeft}>
            {nextProject && (
              <button onClick={() => exitGallery(`/projects/${nextProject.slug}`)} className={styles.topBarLink}>Next Project</button>
            )}
            {hasInfo && (
              <button onClick={() => setShowInfoOverlay(true)} className={styles.topBarLink}>Info</button>
            )}
          </div>
        )}

        <div className={styles.slideCounter} aria-live="polite" aria-atomic="true">
          {currentSlide + 1}/{totalViews}
        </div>
      </footer>

      {/* ── Info Overlay ────────────────────────────────────── */}
      {showInfoOverlay && (
        <div ref={overlayRef} className={styles.infoOverlay} role="dialog" aria-modal="true" aria-label={`About ${title}`}>
          <div className={styles.infoOverlayHeader}>
            <span className={styles.infoOverlayTitle}>{title}</span>
            <button onClick={() => setShowInfoOverlay(false)} className={styles.infoOverlayClose}>Close</button>
          </div>
          <div className={styles.infoOverlayContent}>
            {description && (
              <div className={styles.infoOverlayDescription}>
                <PortableText value={description} />
              </div>
            )}
            {photographer && (
              <p className={styles.infoOverlayCredit}>Photography by {photographer}</p>
            )}
            {press && press.length > 0 && (
              <PressCredits press={press} className={styles.infoOverlayPress} />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
