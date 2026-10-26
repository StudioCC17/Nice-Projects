'use client'

import {useEffect, useLayoutEffect, useRef, useState} from 'react'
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
  const [isReturningFade, setIsReturningFade] = useState(false)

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
    setIsReturningFade(true)
  }, [])

  // Once the splash has been removed from the layout, scroll so the project
  // that was clicked sits where it was on screen.
  useLayoutEffect(() => {
    const pending = pendingScroll.current
    if (!returning || !pending?.slug) return
    pendingScroll.current = null
    const section = document.querySelector<HTMLElement>(
      `[data-project="${CSS.escape(pending.slug)}"]`,
    )
    if (section) {
      window.scrollTo(0, section.getBoundingClientRect().top + window.scrollY - pending.top)
    }
  }, [returning])

  useEffect(() => {
    if (!returning) return
    // Wait one paint at opacity: 0, then flip to opacity: 1 so the transition fires
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setIsReturningFade(false))
    })
  }, [returning])

  // Keep the address bar in step with the panel so the Studio view has a
  // shareable URL. replaceState avoids adding history entries.
  const setView = (studioView: boolean) => {
    setIsStudioView(studioView)
    window.history.replaceState(null, '', studioView ? '/about' : '/')
  }

  const handleToggleView = () => {
    if (!isStudioView) {
      scrollBeforeStudio.current = window.scrollY
      window.scrollTo(0, 0)
    }
    setView(!isStudioView)
  }

  useEffect(() => {
    if (!isStudioView && scrollBeforeStudio.current > 0) {
      window.scrollTo({top: scrollBeforeStudio.current, behavior: 'instant'})
    }
  }, [isStudioView])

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
          className={`${styles.workView} ${isStudioView ? styles.hidden : ''} ${isNavigating ? styles.fadeOut : ''} ${isReturningFade ? styles.returning : ''}`}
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

          <ProjectList projects={projects} onNavigate={() => setIsNavigating(true)} />
        </div>

        <div
          className={`${styles.studioOverlay} ${isStudioView ? styles.active : ''}`}
          aria-hidden={!isStudioView || undefined}
        >
          {studio && <StudioOverlay studio={studio} />}
        </div>
      </main>
    </div>
  )
}
