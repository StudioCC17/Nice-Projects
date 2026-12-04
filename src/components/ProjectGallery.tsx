'use client'

import {Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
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
const FADE_OUT = 0.2 // description and UI
const CROSSFADE_OUT = 0.45 // the slide being left, all its images together
const FADE_IN = 0.45 // each image of the arriving slide, overlapping it...
const FADE_STAGGER = 0.15 // ...one after another
const FADE_IN_DESC = 0.5 // the description, alongside the title
const FIRST_IMAGE_DELAY = 0.1 // on opening a project, after the title and description
const SLIDE_EASE = 'sine.inOut'
const UI_FADE = 0.3

/**
 * The shape of the canvas slides are composed on in the Studio. Image x, y
 * and width are percentages of this frame; image heights follow from each
 * image's own aspect ratio.
 */
const AUTHORED_ASPECT = 16 / 10

/**
 * Where to put a slide's frame on screen.
 *
 * The frame is drawn exactly as in the Studio: the full window width, at
 * 16:10, centred vertically. Only if that would put an image closer than
 * the minimum gap to a window edge (e.g. on a wide 16:9 or ultrawide
 * screen) is the whole slide moved, and if moving isn't enough, scaled
 * down, by just enough to clear the edge. Everything moves together, so
 * overlaps stay exactly as composed.
 */
function placeFrame(images: PositionedImage[], winW: number, winH: number) {
  const gap = Math.max(24, 0.025 * Math.min(winW, winH))
  // Top and bottom also stay clear of the header and footer text (the bars
  // are 50px tall), with a little air beneath them.
  const gapY = Math.max(gap, 64)
  const frameW = winW
  if (!images.length) return {x: 0, y: 0, scale: 1}
  const frameH = winW / AUTHORED_ASPECT
  const frameTop = (winH - frameH) / 2

  // Bounding box of the images, in screen pixels, at the authored layout
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const img of images) {
    const dims = img.image.asset.metadata?.dimensions
    const imgAspect = dims && dims.height > 0 ? dims.width / dims.height : 1
    const x = (img.x / 100) * frameW
    const y = frameTop + (img.y / 100) * frameH
    const w = (img.width / 100) * frameW
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + w)
    bottom = Math.max(bottom, y + w / imgAspect)
  }

  const boxW = right - left
  const boxH = bottom - top
  const scale = Math.min(1, (winW - 2 * gap) / boxW, (winH - 2 * gapY) / boxH)

  // Scale about the centre of the images, then nudge back inside the gaps.
  const cx = (left + right) / 2
  const cy = (top + bottom) / 2
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)
  const newLeft = clamp(cx - (boxW * scale) / 2, gap, winW - gap - boxW * scale)
  const newTop = clamp(cy - (boxH * scale) / 2, gapY, winH - gapY - boxH * scale)

  // Transform for the frame (placed at the window's top-left, origin
  // top-left) that puts the images' box at newLeft/newTop.
  return {
    x: newLeft - left * scale,
    y: newTop - (top - frameTop) * scale,
    scale,
  }
}

/** Resolves once every image in `container` has loaded and decoded (or after `timeout` ms). */
function imagesReady(container: HTMLElement | null, timeout = 1200): Promise<void> {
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
            {/* The slash is joined to the item after it by a non-breaking
                space, so a line only ever breaks before a slash. */}
            {index > 0 && (
              <>
                {' '}
                <span className={styles.pressDivider}>/{'\u00a0'}</span>
              </>
            )}
            {href ? (
              <a href={href} target="_blank" rel="noopener noreferrer" className={styles.pressLink}>{item.publication}</a>
            ) : (
              <span className={styles.pressItem}>{item.publication}</span>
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
  const slides = useMemo(() => gallery ?? [], [gallery])

  // null until the viewport has been measured in the browser, so nothing
  // animates on a guess and then corrects itself.
  const [mode, setMode] = useState<'desktop' | 'mobile' | null>(null)
  const isMobile = mode === 'mobile'

  const [currentSlide, setCurrentSlide] = useState(0)
  // Views still on screen while they crossfade out under the current one.
  const [leaving, setLeaving] = useState<number[]>([])
  const [showTitle, setShowTitle] = useState(true)
  const [showNav, setShowNav] = useState(false)
  const [descReady, setDescReady] = useState(false)
  const [showInfoOverlay, setShowInfoOverlay] = useState(false)

  const rootRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLDivElement>(null)
  const topBarRef = useRef<HTMLElement>(null)
  const topBarTitleRef = useRef<HTMLDivElement>(null)
  const bottomBarRef = useRef<HTMLElement>(null)
  const descRef = useRef<HTMLDivElement>(null)
  const slideAreaRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)

  // Bumped whenever the slide changes, so a crossfade still waiting for its
  // images can tell it's out of date and skip itself.
  const revealId = useRef(0)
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

  // Each view is its own layer (desktop frame + mobile screen), so the one
  // being left can crossfade with the one arriving.
  const layerFor = useCallback(
    (key: string, mobile: boolean) =>
      slideAreaRef.current?.querySelector<HTMLElement>(
        `[${mobile ? 'data-mobile' : 'data-stage'}="${CSS.escape(key)}"]`,
      ) ?? null,
    [],
  )

  // Position the current desktop frame for this slide and window (see placeFrame).
  const placeStage = useCallback(() => {
    const stage = activeSlide && layerFor(activeSlide.key, false)
    if (!stage) return
    gsap.set(stage, {
      ...placeFrame(activeSlide.images, window.innerWidth, window.innerHeight),
      transformOrigin: '0 0',
    })
  }, [activeSlide, layerFor])

  useEffect(() => {
    window.addEventListener('resize', placeStage)
    return () => window.removeEventListener('resize', placeStage)
  }, [placeStage])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)')
    const update = () => {
      setMode(mq.matches ? 'mobile' : 'desktop')
      // Slide numbering differs between the two layouts, so start over.
      setCurrentSlide(0)
      setLeaving([])
    }
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  // ── Entrance ───────────────────────────────────────────────
  useGSAP(() => {
    gsap.to(rootRef.current, {autoAlpha: 1, duration: 0.2})
  })

  // On desktop the description arrives with the title and the images follow.
  // On mobile the top bar, description and bottom bar wait for the title
  // splash, which hides itself after 2s; the first image starts fading in
  // half a second before, so the two overlap.
  useEffect(() => {
    if (!mode) return
    const delay = isMobile ? 2200 : 1000
    const timers = [
      setTimeout(() => setShowNav(true), isMobile ? delay : 0),
      setTimeout(() => setDescReady(true), isMobile ? delay : 0),
    ]
    if (isMobile) timers.push(setTimeout(() => setShowTitle(false), 2000))
    return () => timers.forEach(clearTimeout)
  }, [mode, isMobile])

  // Desktop: the title sits a little above the middle of the screen, but
  // always above the description, which on some projects is tall.
  const placeTitle = useCallback(() => {
    const titleEl = titleRef.current
    const desc = descRef.current?.getBoundingClientRect()
    if (!titleEl) return
    if (isMobile || !desc?.height) {
      gsap.set(titleEl, {clearProps: 'paddingBottom'})
      return
    }
    const gap = 24
    gsap.set(titleEl, {
      paddingBottom: Math.max(window.innerHeight * 0.24, window.innerHeight - desc.top + gap),
    })
  }, [isMobile])

  useLayoutEffect(() => {
    if (!mode) return
    placeTitle()
    // The description's height can change once the web fonts arrive.
    document.fonts?.ready.then(placeTitle)
    window.addEventListener('resize', placeTitle)
    return () => window.removeEventListener('resize', placeTitle)
  }, [mode, placeTitle])

  // Desktop: the title shows whenever the first slide does, including on
  // coming back round to it. Mobile: a title screen that clears after 2s.
  // The big title comes in word by word; it goes all at once.
  const titleVisible = isMobile ? showTitle && !!mode : mode === 'desktop' && currentSlide === 0
  // Any fade still running or waiting to start is stopped first: a hide
  // that hasn't rendered yet would otherwise carry on after a quick show and
  // leave the title invisible.
  useGSAP(
    () => {
      const el = titleRef.current
      if (!el) return
      const words = gsap.utils.toArray<HTMLElement>('[data-word]', el)
      gsap.killTweensOf([el, ...words])
      if (!titleVisible) {
        // On phones a softer fade, crossfading with the first image
        gsap.to(el, {autoAlpha: 0, duration: isMobile ? 0.5 : 0.2})
        return
      }
      gsap.set(el, {autoAlpha: 1})
      gsap.fromTo(words, {autoAlpha: 0}, {autoAlpha: 1, duration: 0.4, stagger: 0.22})
    },
    {dependencies: [titleVisible, title, isMobile]},
  )
  useFade(topBarRef, showNav)
  // On desktop the first slide already shows the title large.
  useFade(topBarTitleRef, isMobile || currentSlide !== 0)
  useFade(bottomBarRef, mode === 'desktop' || showNav)
  const showDesc = currentSlide === 0 && descReady
  useFade(descRef, showDesc, showDesc ? FADE_IN_DESC : FADE_OUT)

  // ── Slide images ───────────────────────────────────────────
  // Runs after each slide change has rendered (before paint). The slide
  // being left stays fully visible until the arriving slide's images have
  // decoded (so nothing appears half-drawn and the screen is never blank),
  // then the two crossfade: the old images fade out together as the new
  // ones fade in one after another.
  useGSAP(
    (_, contextSafe) => {
      if (!mode || !activeSlide) return
      const id = ++revealId.current
      placeStage()
      const layer = layerFor(activeSlide.key, isMobile)
      const items = gsap.utils.toArray<HTMLElement>('[data-slide-item]', layer)
      // Coming back to a view that was still fading out: stop that.
      gsap.killTweensOf(items)

      // The very first view waits for the title splash.
      const firstDelay = hasNavigated.current ? 0 : isMobile ? 1.3 : 0.4
      const started = performance.now()
      const reveal = contextSafe!(() => {
        if (id !== revealId.current) return
        const elapsed = (performance.now() - started) / 1000
        // Changing slide crossfades straight away; the first view waits.
        const delay = hasNavigated.current ? 0 : Math.max(0, firstDelay - elapsed) + FIRST_IMAGE_DELAY

        const leavingLayers = gsap.utils.toArray<HTMLElement>(
          isMobile ? '[data-mobile][data-leaving]' : '[data-stage][data-leaving]',
          slideAreaRef.current,
        )
        const outgoing = leavingLayers.flatMap((el) =>
          gsap.utils.toArray<HTMLElement>('[data-slide-item]', el),
        )
        const done = leavingLayers.map((el) => Number(el.dataset.index))
        gsap.to(outgoing, {
          autoAlpha: 0,
          duration: CROSSFADE_OUT,
          ease: SLIDE_EASE,
          onComplete: () => setLeaving((l) => l.filter((i) => !done.includes(i))),
        })
        gsap.to(items, {
          autoAlpha: 1,
          duration: FADE_IN,
          stagger: FADE_STAGGER,
          ease: SLIDE_EASE,
          delay,
        })
      })
      imagesReady(layer).then(reveal)
    },
    {dependencies: [currentSlide, mode, activeSlide?.key]},
  )

  // Never blocked: a click mid-crossfade simply moves on, and whatever is
  // on screen joins the views fading out.
  const transitionToSlide = useCallback(
    (nextIndex: number) => {
      if (isExiting.current || totalViews < 2) return
      hasNavigated.current = true
      setShowTitle(false)
      setLeaving((l) => [...l.filter((i) => i !== nextIndex && i !== currentSlide), currentSlide])
      setCurrentSlide(nextIndex)
    },
    [currentSlide, totalViews],
  )

  const goToNext = useCallback(() => {
    transitionToSlide(currentSlide < totalViews - 1 ? currentSlide + 1 : 0)
  }, [currentSlide, totalViews, transitionToSlide])

  const goToPrev = useCallback(() => {
    transitionToSlide(currentSlide > 0 ? currentSlide - 1 : totalViews - 1)
  }, [currentSlide, totalViews, transitionToSlide])

  // Touch: a sideways swipe changes slide (left for the next, right for the
  // previous). A mostly vertical or short movement is left alone, so taps
  // on either half still work as before.
  const touchStart = useRef<{x: number; y: number} | null>(null)
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    touchStart.current = e.touches.length === 1 ? {x: t.clientX, y: t.clientY} : null
  }
  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    const t = e.changedTouches[0]
    if (!start || !t) return
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2) return
    if (dx < 0) goToNext()
    else goToPrev()
  }

  const exitGallery = useCallback(
    (destination: string) => {
      if (isExiting.current) return
      isExiting.current = true
      if (destination === '/') {
        // Return to this project on the homepage. Keep where its row sat on
        // screen if the visitor clicked it there; otherwise (direct link,
        // Next Project, a refresh) put its row near the top.
        let top = window.innerHeight * 0.08
        try {
          const saved = JSON.parse(sessionStorage.getItem('scrollPosition') ?? 'null')
          if (saved?.slug === project.slug && typeof saved.top === 'number') top = saved.top
        } catch {}
        sessionStorage.setItem('scrollPosition', JSON.stringify({slug: project.slug, top}))
      }
      gsap.to(rootRef.current, {
        autoAlpha: 0,
        duration: UI_FADE,
        // Going home: the homepage restores its own scroll position, so stop
        // Next.js from jumping to the top first.
        onComplete: () =>
          router.push(destination, destination === '/' ? {scroll: false} : undefined),
      })
    },
    [router, project.slug],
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

  // Load the next two views and the previous one ahead of time, at the
  // size this layout uses, so a slide is ready the moment it's asked for.
  useEffect(() => {
    if (!mode || totalViews < 2) return
    const around = [1, 2, -1].map((step) => (currentSlide + step + totalViews) % totalViews)
    for (const index of new Set(around)) {
      for (const img of slideViews[index]?.images ?? []) {
        if (!img.image?.asset) continue
        const preload = new Image()
        preload.decoding = 'async'
        preload.src = urlFor(img.image).width(isMobile ? 800 : 1400).auto('format').url()
      }
    }
  }, [currentSlide, totalViews, slideViews, mode, isMobile])

  if (totalViews === 0) {
    return (
      <div className={styles.empty}>
        <p>No gallery slides yet.</p>
        <Link href="/">Back to work</Link>
      </div>
    )
  }

  const layerIndexes = [...leaving.filter((i) => i !== currentSlide && i < totalViews), currentSlide]
  const hasInfo = (description && description.length > 0) || (press && press.length > 0)

  return (
    <div ref={rootRef} className={`site ${styles.gallery}`}>
      {/* ── Top Bar ─────────────────────────────────────────── */}
      <header ref={topBarRef} className={styles.topBar}>
        <div ref={topBarTitleRef} className={styles.topBarTitle}>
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
      <div
        ref={slideAreaRef}
        className={styles.slideArea}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          touchStart.current = null
        }}
      >
        <div ref={titleRef} className={styles.titleSplash}>
          <h3 className={styles.titleSplashText}>
            {title.trim().split(/\s+/).map((word, i) => (
              <Fragment key={i}>
                {i > 0 && ' '}
                <span data-word>{word}</span>
              </Fragment>
            ))}
          </h3>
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

        {/* Leaving views first, so the arriving one sits on top. */}
        <div className={styles.slideCanvas}>
          {layerIndexes.map((index) => {
            const view = slideViews[index]
            return (
              <div
                key={view.key}
                data-stage={view.key}
                data-index={index}
                data-leaving={index !== currentSlide || undefined}
                className={styles.slideStage}
              >
                {view.images.map((img, imgIndex) => (
                  <div
                    key={img._key}
                    data-slide-item
                    className={styles.slideImageWrapper}
                    style={{
                      left: `${img.x}%`,
                      top: `${img.y}%`,
                      width: `${img.width}%`,
                      zIndex: img.zIndex,
                    }}
                  >
                    <img
                      src={urlFor(img.image).width(1400).auto('format').url()}
                      alt={img.alt ?? title}
                      fetchPriority={index === 0 ? 'high' : undefined}
                      className={styles.slideImage}
                    />
                    {index === 0 && imgIndex === 0 && photographer && (
                      <p className={styles.photoCredit}>Photography by {photographer}</p>
                    )}
                  </div>
                ))}
              </div>
            )
          })}
        </div>

        {layerIndexes.map((index) => {
          const view = slideViews[index]
          return (
            <div
              key={view.key}
              data-mobile={view.key}
              data-index={index}
              data-leaving={index !== currentSlide || undefined}
              className={styles.slideMobile}
            >
              {view.images.map((img, imgIndex) => {
                const dims = img.image.asset.metadata?.dimensions
                const sized = dims && dims.width > 0 && dims.height > 0
                return (
                <div key={img._key} data-slide-item className={styles.slideMobileItem}>
                  {/* Sized from the image's own dimensions, so every slide's
                      image is sized the same way, before it has loaded, and
                      the credit under the first can't narrow it. */}
                  <img
                    src={urlFor(img.image).width(800).auto('format').url()}
                    alt={img.alt ?? title}
                    width={sized ? dims.width : undefined}
                    height={sized ? dims.height : undefined}
                    fetchPriority={index === 0 ? 'high' : undefined}
                    className={`${styles.slideImage} ${sized ? styles.slideImageSized : ''}`}
                    style={sized ? ({'--aspect': dims.width / dims.height} as React.CSSProperties) : undefined}
                  />
                  {index === 0 && imgIndex === 0 && photographer && (
                    <p className={styles.photoCredit}>Photography by {photographer}</p>
                  )}
                </div>
                )
              })}
            </div>
          )
        })}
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
