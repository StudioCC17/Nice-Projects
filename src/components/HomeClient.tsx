'use client'

import {useLayoutEffect, useRef, useState} from 'react'
import {gsap, useGSAP, EASE_OUT} from '@/lib/motion'
import {Header} from '@/components/Header'
import {LandingSplash} from '@/components/LandingSplash'
import {ProjectList} from '@/components/ProjectList'
import {StudioOverlay} from '@/components/StudioOverlay'
import styles from './HomeClient.module.css'

interface HomeClientProps {
  settings: any
  projects: any[]
  studio: any
  initialView?: 'work' | 'studio'
}

export function HomeClient({settings, projects, studio, initialView = 'work'}: HomeClientProps) {
  // Whether we've come back from a project gallery is only knowable in the
  // browser (sessionStorage), so the first render always matches the server
  // and the layout effect below adjusts state before the first paint.
  const [returning, setReturning] = useState(false)

  const [isStudioView, setIsStudioView] = useState(initialView === 'studio')
  const [isNavigating, setIsNavigating] = useState(false)
  const [splashActive, setSplashActive] = useState(initialView === 'work')

  const workRef = useRef<HTMLDivElement>(null)
  const studioRef = useRef<HTMLDivElement>(null)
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
    setSplashActive(false)
  }, [])

  // Once the splash has been removed from the layout, scroll so the project
  // that was clicked sits where it was on screen, then fade the page in.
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
        if (section) {
          window.scrollTo(0, section.getBoundingClientRect().top + window.scrollY - pending.top)
        }
      }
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

  // Fade the current view out, then switch; the effect below brings the
  // other view in.
  const handleToggleView = () => {
    if (isSwitching.current) return
    isSwitching.current = true
    const leaving = isStudioView ? studioRef.current : workRef.current
    gsap.to(leaving, {
      autoAlpha: 0,
      duration: 0.25,
      onComplete: () => {
        isSwitching.current = false
        if (!isStudioView) {
          scrollBeforeStudio.current = window.scrollY
          window.scrollTo(0, 0)
        }
        setView(!isStudioView)
      },
    })
  }

  // Studio (/about): a gentle entrance, each block fading in in turn.
  // Work: fade back in where the visitor left off. Runs before paint.
  // The first run only matters when the page opens on /about.
  const isFirstViewRun = useRef(true)
  useGSAP(
    () => {
      const first = isFirstViewRun.current
      isFirstViewRun.current = false
      const blocks = gsap.utils.toArray<HTMLElement>('[data-reveal]', studioRef.current)

      if (isStudioView) {
        gsap.set(workRef.current, {autoAlpha: 0})
        gsap.set(studioRef.current, {autoAlpha: 1})
        gsap.fromTo(
          blocks,
          {autoAlpha: 0},
          {autoAlpha: 1, duration: 0.5, ease: EASE_OUT, delay: first ? 0.15 : 0.05},
        )
        return
      }

      if (first) return
      gsap.set(studioRef.current, {autoAlpha: 0})
      gsap.set(blocks, {autoAlpha: 0})
      if (scrollBeforeStudio.current > 0) {
        window.scrollTo({top: scrollBeforeStudio.current, behavior: 'instant'})
      }
      gsap.fromTo(workRef.current, {autoAlpha: 0}, {autoAlpha: 1, duration: 0.3})
    },
    {dependencies: [isStudioView]},
  )

  const handleNavigate = () => {
    // Start from an inline opacity of 1, so the .navigating class (opacity 0)
    // can't hide the page before the fade has run.
    gsap.fromTo(workRef.current, {autoAlpha: 1}, {autoAlpha: 0, duration: 0.3})
    setIsNavigating(true)
  }

  const showHeader = !hasSplash || !splashActive

  return (
    <div className="site">
      {showHeader && (
        <Header
          logoUrl={logoUrl}
          logoMobileUrl={logoMobileUrl}
          isStudioView={isStudioView}
          onToggleView={handleToggleView}
          isNavigating={isNavigating}
          shouldFade={returning}
        />
      )}

      <main className={styles.main}>
        <div
          ref={workRef}
          className={`${isStudioView ? styles.hidden : ''} ${isNavigating ? styles.navigating : ''}`}
          aria-hidden={isStudioView || undefined}
        >
          {hasSplash && splashActive && (
            <LandingSplash
              logoUrl={logoUrl}
              logoMobileUrl={logoMobileUrl}
              images={landingImages}
              onLogoShrunk={() => {}}
              onScrolledPast={() => {}}
              onStudioClick={() => {
                setSplashActive(false)
                setView(true)
              }}
            />
          )}

          <ProjectList projects={projects} onNavigate={handleNavigate} />
        </div>

        <div
          ref={studioRef}
          className={`${styles.studioOverlay} ${isStudioView ? styles.active : ''}`}
          aria-hidden={!isStudioView || undefined}
        >
          {studio && <StudioOverlay studio={studio} />}
        </div>
      </main>
    </div>
  )
}
