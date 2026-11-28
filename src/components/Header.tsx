'use client'

import {useCallback, useRef, useState} from 'react'
import {gsap, useGSAP} from '@/lib/motion'
import Image from 'next/image'
import styles from './Header.module.css'

interface HeaderProps {
  logoUrl?: string
  logoMobileUrl?: string
  isStudioView: boolean
  onToggleView: () => void
  isNavigating?: boolean
  shouldFade?: boolean
  // Mounted hidden (behind the homepage splash) so its logo is loaded and
  // ready; whoever hides it reveals it.
  concealed?: boolean
  ref?: React.Ref<HTMLElement>
}

export function Header({
  logoUrl,
  logoMobileUrl,
  isStudioView,
  onToggleView,
  isNavigating,
  shouldFade = false,
  concealed = false,
  ref,
}: HeaderProps) {
  const headerRef = useRef<HTMLElement>(null)
  const setHeaderRef = useCallback(
    (el: HTMLElement | null) => {
      headerRef.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref) ref.current = el
    },
    [ref],
  )
  const [logoLoaded, setLogoLoaded] = useState(false)
  // Coming back from a project, the header starts hidden and fades in once
  // its logo has loaded. Fixed at mount so React never re-applies it over GSAP.
  const [startHidden] = useState(shouldFade || concealed)

  const handleLogoRef = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0) {
      el.decode().then(() => setLogoLoaded(true)).catch(() => setLogoLoaded(true))
    }
  }, [])

  const handleLogoLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget
    el.decode().then(() => setLogoLoaded(true)).catch(() => setLogoLoaded(true))
  }, [])

  // The Studio view scrolls in its own layer, not the window.
  const scrollToTop = () => {
    const target = isStudioView ? document.querySelector('[data-studio-scroll]') : window
    target?.scrollTo({top: 0, behavior: 'smooth'})
  }

  useGSAP(
    () => {
      if (isNavigating) {
        gsap.to(headerRef.current, {autoAlpha: 0, duration: 0.3})
      } else if (shouldFade && logoLoaded) {
        gsap.to(headerRef.current, {autoAlpha: 1, duration: 0.25})
      }
    },
    {dependencies: [isNavigating, shouldFade, logoLoaded]},
  )

  return (
    <header
      ref={setHeaderRef}
      className={styles.header}
      style={startHidden ? {opacity: 0, visibility: 'hidden'} : undefined}
    >
      <div className={styles.logoContainer}>
        {logoUrl && (
          <Image
            ref={handleLogoRef}
            src={logoUrl}
            alt="Nice Projects"
            width={600}
            height={100}
            className={`${styles.logo} ${styles.desktopLogo}`}
            priority
            onLoad={handleLogoLoad}
            onClick={scrollToTop}
            data-pointer
          />
        )}
        {(logoMobileUrl || logoUrl) && (
          <Image
            ref={handleLogoRef}
            src={logoMobileUrl || logoUrl!}
            alt="Nice Projects"
            width={600}
            height={100}
            className={`${styles.logo} ${styles.mobileLogo}`}
            priority
            onLoad={handleLogoLoad}
            onClick={scrollToTop}
            data-pointer
          />
        )}
      </div>
      <nav className={styles.nav}>
        <button
          type="button"
          className={styles.navButton}
          onClick={onToggleView}
        >
          {isStudioView ? 'Work' : 'Studio'}
        </button>
      </nav>
    </header>
  )
}