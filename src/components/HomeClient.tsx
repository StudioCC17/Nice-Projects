'use client'

import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {gsap, useGSAP, EASE_OUT} from '@/lib/motion'
import {scrollPageTo, startElementScroll} from '@/lib/smoothScroll'
import {Header} from '@/components/Header'
import {LandingSplash, type SplashSlide} from '@/components/LandingSplash'
import {ProjectList} from '@/components/ProjectList'
import {StudioOverlay} from '@/components/StudioOverlay'
import styles from './HomeClient.module.css'

const VIEW_CROSSFADE = 0.3 // between Work and Studio

/** The project images on screen, top to bottom, left to right: the order
 *  they come in on return from a project, and go out on leaving for one. */
function imagesInView() {
  return [...document.querySelectorAll<HTMLImageElement>('section[data-project] img')]
    .filter((img) => {
      if (!img.getClientRects().length) return false
      const r = img.getBoundingClientRect()
      return r.top < window.innerHeight && r.top + Math.max(r.height, 1) > 0
    })
    .sort((a, b) => {
      const ra = a.getBoundingClientRect()
      const rb = b.getBoundingClientRect()
      return Math.round(ra.top - rb.top) || ra.left - rb.left
    })
}

interface HomeClientProps {
  settings: any
  projects: any[]
  studio: any
  initialView?: 'work' | 'studio'
  splashSlides?: SplashSlide[]
}

export function HomeClient({settings, projects, studio, initialView = 'work', splashSlides}: HomeClientProps) {
  // Whether we've come back from a project gallery is only knowable in the
  // browser (sessionStorage), so the first render always matches the server
  // and the layout effect below adjusts state before the first paint.
  const [returning, setReturning] = useState(false)

  const [isStudioView, setIsStudioView] = useState(initialView === 'studio')
  const [isNavigating, setIsNavigating] = useState(false)
  // Whether the splash logo has shrunk to the top, where it matches the
  // header logo exactly
  const logoShrunk = useRef(false)

  const workRef = useRef<HTMLDivElement>(null)
  const studioRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLElement>(null)

  // The Studio view scrolls in its own layer, so it gets its own smooth
  // scroller (the window's skips it).
  useEffect(() => {
    const wrapper = studioRef.current
    const content = wrapper?.firstElementChild
    if (!wrapper || !(content instanceof HTMLElement)) return
    return startElementScroll(wrapper, content).stop
  }, [])
  const isSwitching = useRef(false)
  const scrollBeforeStudio = useRef(0)
  const pendingScroll = useRef<{slug: string; top: number} | null>(null)

  const logoUrl = settings?.logo?.asset?.url
  const logoMobileUrl = settings?.logoMobile?.asset?.url
  const landingMode = settings?.landingMode ?? 'random'
  const landingImages =
    landingMode === 'curated'
      ? settings?.curatedPoolImages?.length
        ? settings.curatedPoolImages
        : settings?.landingImages // fallback if curated is empty
      : settings?.landingImages
  const hasSplash = logoUrl && landingImages?.length > 0

  useLayoutEffect(() => {
    const saved = sessionStorage.getItem('scrollPosition')
    if (saved === null) return

    sessionStorage.removeItem('scrollPosition')
    try {
      pendingScroll.current = JSON.parse(saved)
    } catch {
      pendingScroll.current = null
    }
    // Deliberate: sessionStorage can't be read during render without a
    // server/client mismatch, so state is corrected here, before first paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReturning(true)
  }, [])

  // Scroll so the top of that project's first image sits exactly at the top
  // of the window, then bring the page in, its images one after another.
  // Both happen before the first paint, so there's no jump.
  useGSAP(
    () => {
      if (!returning) return
      const pending = pendingScroll.current
      pendingScroll.current = null
      if (pending?.slug) {
        const section = document.querySelector<HTMLElement>(
          `[data-project="${CSS.escape(pending.slug)}"]`,
        )
        const shown = [...(section?.querySelectorAll('img') ?? [])].filter((img) => img.getClientRects().length)
        if (shown.length) {
          const imageTop = Math.min(...shown.map((img) => img.getBoundingClientRect().top))
          scrollPageTo(Math.round(window.scrollY + imageTop), {immediate: true})
        }
      }
      const inView = imagesInView()
      // Once they're all ready (or after 1.5s at most), one after another,
      // as in the gallery.
      inView.forEach((img) => {
        img.dataset.sequenced = 'true'
      })
      const ready = Promise.all(inView.map((img) => img.decode().catch(() => {})))
      const timeout = new Promise((resolve) => setTimeout(resolve, 1500))
      Promise.race([ready, timeout]).then(() => {
        gsap.to(inView, {autoAlpha: 1, duration: 0.45, stagger: 0.15})
      })
      gsap.fromTo(workRef.current, {autoAlpha: 0}, {autoAlpha: 1, duration: 0.4})
    },
    {dependencies: [returning]},
  )

  // Keep the address bar in step with the panel so the Studio view has a
  // shareable URL. replaceState avoids adding history entries.
  const setView = (studioView: boolean) => {
    setIsStudioView(studioView)
    window.history.replaceState(null, '', studioView ? '/about' : '/')
  }

  // Switch straight away; the effect below crossfades the two views.
  const handleToggleView = () => {
    if (isSwitching.current) return
    isSwitching.current = true
    if (!isStudioView) scrollBeforeStudio.current = window.scrollY
    setView(!isStudioView)
  }

  // Opening on /about: the Studio blocks fade in. Switching between Work and
  // Studio: the two views crossfade. The Studio view is an opaque layer over
  // the work page, so the work page's scroll can change unseen behind it.
  // Each tween starts from an explicit value, as the .hidden/.active classes
  // switch at the same moment.
  const isFirstViewRun = useRef(true)
  useGSAP(
    () => {
      const first = isFirstViewRun.current
      isFirstViewRun.current = false
      const blocks = gsap.utils.toArray<HTMLElement>('[data-reveal]', studioRef.current)

      if (isStudioView) {
        if (first) {
          gsap.set(workRef.current, {autoAlpha: 0})
          gsap.set(studioRef.current, {autoAlpha: 1})
          gsap.fromTo(blocks, {autoAlpha: 0}, {autoAlpha: 1, duration: 0.5, ease: EASE_OUT, delay: 0.15})
          return
        }
        gsap.set(blocks, {autoAlpha: 1})
        gsap.fromTo(workRef.current, {autoAlpha: 1}, {autoAlpha: 0, duration: VIEW_CROSSFADE})
        gsap.fromTo(
          studioRef.current,
          {autoAlpha: 0},
          {
            autoAlpha: 1,
            duration: VIEW_CROSSFADE,
            onComplete: () => {
              scrollPageTo(0, {immediate: true})
              isSwitching.current = false
            },
          },
        )
        return
      }

      if (first) return
      if (scrollBeforeStudio.current > 0) {
        scrollPageTo(scrollBeforeStudio.current, {immediate: true})
      }
      // Back on the work page the splash shows the logo and Studio link, so
      // the header goes. If the splash logo is at the top it's identical to
      // the header logo: only the header's Work link fades, then the two
      // logos swap in one frame. Otherwise the header fades out.
      const header = headerRef.current
      const headerNav = header?.querySelector('nav')
      if (hasSplash && header) {
        if (logoShrunk.current) {
          gsap.fromTo(headerNav ?? [], {autoAlpha: 1}, {
            autoAlpha: 0,
            duration: VIEW_CROSSFADE,
            onComplete: () => {
              gsap.set(header, {autoAlpha: 0})
              gsap.set(headerNav ?? [], {autoAlpha: 1})
            },
          })
        } else {
          gsap.fromTo(header, {autoAlpha: 1}, {autoAlpha: 0, duration: VIEW_CROSSFADE})
        }
      }
      gsap.fromTo(workRef.current, {autoAlpha: 0}, {autoAlpha: 1, duration: VIEW_CROSSFADE})
      gsap.fromTo(
        studioRef.current,
        {autoAlpha: 1},
        {
          autoAlpha: 0,
          duration: VIEW_CROSSFADE,
          onComplete: () => {
            isSwitching.current = false
          },
        },
      )
    },
    {dependencies: [isStudioView]},
  )

  // Leaving for a project: the images on screen fade out one after another,
  // as they come in, then the rest of the page (logo, header) goes with them.
  // Resolves when it's done; false if already leaving.
  const leaving = useRef(false)
  const handleNavigate = () => {
    if (leaving.current) return false as const
    leaving.current = true
    const shown = imagesInView()
    // Images still loading mustn't fade in on their own on the way out.
    document.querySelectorAll<HTMLImageElement>('section[data-project] img').forEach((img) => {
      img.dataset.sequenced = 'true'
    })
    return new Promise<void>((resolve) => {
      const tl = gsap.timeline({onComplete: resolve})
      if (shown.length) tl.to(shown, {autoAlpha: 0, duration: 0.35, stagger: 0.08, ease: 'power1.out'})
      // Start from an inline opacity of 1, so the .navigating class
      // (opacity 0) can't hide the page before the fade has run.
      tl.call(() => setIsNavigating(true), [], shown.length ? '-=0.25' : 0)
      tl.fromTo(workRef.current, {autoAlpha: 1}, {autoAlpha: 0, duration: 0.3}, '<')
    })
  }

  return (
    <div className="site">
      <Header
        ref={headerRef}
        logoUrl={logoUrl}
        logoMobileUrl={logoMobileUrl}
        isStudioView={isStudioView}
        onToggleView={handleToggleView}
        isNavigating={isNavigating}
        shouldFade={returning && !hasSplash}
        concealed={!!hasSplash && !isStudioView}
      />

      <main className={styles.main}>
        <div
          ref={workRef}
          className={`${isStudioView ? styles.hidden : ''} ${isNavigating ? styles.navigating : ''}`}
          aria-hidden={isStudioView || undefined}
        >
          {hasSplash && (
            <LandingSplash
              logoUrl={logoUrl}
              logoMobileUrl={logoMobileUrl}
              images={landingImages}
              slides={splashSlides}
              startShrunk={returning}
              paused={isStudioView}
              onLogoShrunk={() => {
                logoShrunk.current = true
              }}
              onScrolledPast={() => {}}
              onStudioClick={(logoAtTop) => {
                if (isSwitching.current) return false
                isSwitching.current = true
                scrollBeforeStudio.current = window.scrollY
                // The splash logo at the top is the header logo's exact size
                // and place, so the two swap in the same frame. A large splash
                // logo fades out with the work page as the header fades in.
                if (logoAtTop) gsap.set(headerRef.current, {autoAlpha: 1})
                else gsap.fromTo(headerRef.current, {autoAlpha: 0}, {autoAlpha: 1, duration: VIEW_CROSSFADE})
                setView(true)
                return true
              }}
            />
          )}

          <ProjectList projects={projects} onNavigate={handleNavigate} />
        </div>

        <div
          ref={studioRef}
          data-studio-scroll
          className={`${styles.studioOverlay} ${isStudioView ? styles.active : ''}`}
          aria-hidden={!isStudioView || undefined}
        >
          {studio && <StudioOverlay studio={studio} />}
        </div>
      </main>
    </div>
  )
}
