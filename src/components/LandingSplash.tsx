'use client'

import {useCallback, useEffect, useRef, useState} from 'react'
import Image from 'next/image'
import {gsap, useGSAP} from '@/lib/motion'
import styles from './LandingSplash.module.css'

interface LandingSplashProps {
  logoUrl: string
  logoMobileUrl?: string
  images: Array<{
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
  }>
  onLogoShrunk: () => void
  onScrolledPast: () => void
  // Told whether the logo has shrunk to the top; returns whether it switched.
  onStudioClick: (logoAtTop: boolean) => boolean
}

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min
}

export function LandingSplash({logoUrl, logoMobileUrl, images, onLogoShrunk, onScrolledPast, onStudioClick}: LandingSplashProps) {
  const [imageLoaded, setImageLoaded] = useState(false)
  const sectionRef = useRef<HTMLDivElement>(null)
  const logoRef = useRef<HTMLDivElement>(null)
  const [logoLoaded, setLogoLoaded] = useState(false)
  // Only the logo that's displayed counts (the other is display: none).
  const handleLogoRef = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0 && el.getClientRects().length > 0) {
      el.decode().then(() => setLogoLoaded(true)).catch(() => setLogoLoaded(true))
    }
  }, [])
  const handleLogoLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget
    if (el.getClientRects().length === 0) return
    el.decode().then(() => setLogoLoaded(true)).catch(() => setLogoLoaded(true))
  }, [])
  // Never leave the logo hidden if its load is somehow missed.
  useEffect(() => {
    const timer = setTimeout(() => setLogoLoaded(true), 2500)
    return () => clearTimeout(timer)
  }, [])
  const imageRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const hasTriggered = useRef(false)

  const [splash, setSplash] = useState<{
    image: NonNullable<LandingSplashProps['images']>[number]
    width: number
    top: number
    left: number
  } | null>(null)
  const randomImage = splash?.image
  const randomLayout = splash

  // Picked on the client only, so the server render and hydration agree.
  useEffect(() => {
    if (!images?.length) return
    let timer: ReturnType<typeof setTimeout> | undefined

    const place = () => {
      const W = window.innerWidth
      const H = window.innerHeight
      // A window with no size yet (opening, or not on screen) can't be laid out.
      if (!W || !H) return false
      const image = images[Math.floor(Math.random() * images.length)]
      const mobile = W <= 1024
      const dims = image.asset.metadata?.dimensions
      const aspect = dims && dims.height > 0 ? dims.width / dims.height : 1

      const padX = 0.03 * W
      const padY = 0.05 * H

      // Size by share of the screen's area, from one of three bands chosen
      // evenly, so a visit can land small, medium or large whatever the
      // image's shape.
      const bands = mobile
        ? [[0.3, 0.38], [0.38, 0.48], [0.48, 0.6]]
        : [[0.2, 0.27], [0.27, 0.36], [0.36, 0.48]]
      const [lo, hi] = bands[Math.floor(Math.random() * bands.length)]
      let w = Math.sqrt(randomBetween(lo, hi) * W * H * aspect)
      // Never larger than fits inside the margins.
      w = Math.min(w, W - padX * 2, (H - padY * 2) * aspect)
      const h = w / aspect

      // Anywhere it fits, leaning towards the edges and corners rather than
      // the middle, and not too close to where the last visit put it.
      let last: {x: number; y: number} | null = null
      try {
        const saved = JSON.parse(localStorage.getItem('splashSpot') || 'null')
        if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) last = saved
      } catch {}
      // 0..1, more often near 0 or 1 than near 0.5
      const towardsEnds = () => {
        const u = Math.random()
        return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)
      }
      const roomX = Math.max(0, W - w - padX * 2)
      const roomY = Math.max(0, H - h - padY * 2)
      let left = padX
      let top = padY
      for (let tries = 0; tries < 20; tries++) {
        const fx = towardsEnds()
        const fy = towardsEnds()
        left = padX + fx * roomX
        top = padY + fy * roomY
        // Central both across and down: try again.
        if (Math.abs(fx - 0.5) < 0.3 && Math.abs(fy - 0.5) < 0.3) continue
        const x = (left + w / 2) / W
        const y = (top + h / 2) / H
        if (!last || Math.hypot(x - last.x, y - last.y) > 0.25) break
      }
      try {
        localStorage.setItem('splashSpot', JSON.stringify({x: (left + w / 2) / W, y: (top + h / 2) / H}))
      } catch {}

      // Applied from a timer, not an animation frame: frames don't run in a
      // background tab, which would leave the image out until it's shown.
      timer = setTimeout(() =>
        setSplash({image, width: (w / W) * 100, top: (top / H) * 100, left: (left / W) * 100}),
      )
      return true
    }

    if (place()) return () => clearTimeout(timer)
    const onResize = () => {
      if (place()) window.removeEventListener('resize', onResize)
    }
    window.addEventListener('resize', onResize)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [images])

  // The logo starts large and centred, fades in, and shrinks to the top of
  // the screen on the first scroll or click. The shrink animates transform
  // only (no top/width), so it stays smooth.
  useGSAP(() => {
    gsap.set(logoRef.current, {xPercent: -50, yPercent: -50, x: 0, y: 0, transformOrigin: '50% 0%'})
  })
  // Fade in as soon as the logo has loaded, so it never arrives part-way
  // through (or after) its fade.
  useGSAP(
    () => {
      if (logoLoaded) gsap.to(logoRef.current, {autoAlpha: 1, duration: 0.3})
    },
    {dependencies: [logoLoaded]},
  )

  const shrunkLogo = useCallback(() => {
    const el = logoRef.current
    const mobile = window.innerWidth <= 1024
    // Same sizes as before: 67vw → 40vw on desktop, 80vw → 60vw on mobile
    const scale = mobile ? 60 / 80 : 40 / 67
    const height = el?.offsetHeight ?? 0
    return {scale, y: 10 - window.innerHeight / 2 + height / 2}
  }, [])

  useEffect(() => {
    const onResize = () => {
      if (hasTriggered.current) gsap.set(logoRef.current, shrunkLogo())
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [shrunkLogo])

  useGSAP(
    () => {
      if (!imageLoaded) return
      gsap.to(imageRef.current, {autoAlpha: 1, duration: 0.35, delay: 1.2})
      // The Studio link follows just after the image.
      gsap.to(navRef.current, {autoAlpha: 1, duration: 0.35, delay: 1.35})
    },
    {dependencies: [imageLoaded]},
  )

  const triggerShrink = useCallback(() => {
    if (hasTriggered.current) return
    hasTriggered.current = true
    gsap.to(logoRef.current, {...shrunkLogo(), duration: 0.5, delay: 0.1})
    onLogoShrunk()
  }, [onLogoShrunk, shrunkLogo])

  const handleClick = useCallback(() => {
    triggerShrink()
    if (sectionRef.current) {
      const sectionHeight = sectionRef.current.offsetHeight
      window.scrollTo({
        top: sectionHeight,
        behavior: 'smooth',
      })
    }
  }, [triggerShrink])

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 10) {
        triggerShrink()
      }

      if (sectionRef.current) {
        const rect = sectionRef.current.getBoundingClientRect()
        if (rect.bottom < 0) {
          onScrolledPast()
        }
      }
    }

    window.addEventListener('scroll', handleScroll, {passive: true})
    return () => window.removeEventListener('scroll', handleScroll)
  }, [triggerShrink, onScrolledPast])

  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY > 0) triggerShrink()
    }

    window.addEventListener('wheel', handleWheel, {passive: true})
    return () => window.removeEventListener('wheel', handleWheel)
  }, [triggerShrink])

  useEffect(() => {
    let startY = 0

    const handleTouchStart = (e: TouchEvent) => {
      startY = e.touches[0].clientY
    }

    const handleTouchMove = (e: TouchEvent) => {
      if (startY - e.touches[0].clientY > 30) triggerShrink()
    }

    window.addEventListener('touchstart', handleTouchStart, {passive: true})
    window.addEventListener('touchmove', handleTouchMove, {passive: true})
    return () => {
      window.removeEventListener('touchstart', handleTouchStart)
      window.removeEventListener('touchmove', handleTouchMove)
    }
  }, [triggerShrink])

  return (
    <>
      <div ref={sectionRef} className={styles.splash} onClick={handleClick}>
       {randomImage && randomLayout && (
          <div
            ref={imageRef}
            className={styles.imageWrapper}
            style={{
              position: 'absolute',
              width: `${randomLayout.width}vw`,
              top: `${randomLayout.top}vh`,
              left: `${randomLayout.left}vw`,
            }}
          >
            <img
              ref={(el) => {
                if (el?.complete && el.naturalWidth > 0) {
                  el.decode().then(() => setImageLoaded(true)).catch(() => setImageLoaded(true))
                }
              }}
              src={`${randomImage.asset.url}?w=1200&auto=format`}
              alt=""
              className={styles.image}
              onLoad={(e) => {
                const img = e.currentTarget
                img.decode().then(() => setImageLoaded(true)).catch(() => setImageLoaded(true))
              }}
            />
          </div>
        )}
      </div>

      <div ref={logoRef} className={styles.logoWrapper}>
        {logoUrl && (
          <Image
            src={logoUrl}
            alt="Nice Projects"
            width={1200}
            height={200}
            className={`${styles.logo} ${styles.desktopLogo}`}
            priority
            ref={handleLogoRef}
            onLoad={handleLogoLoad}
          />
        )}
        {(logoMobileUrl || logoUrl) && (
          <Image
            src={logoMobileUrl || logoUrl}
            alt="Nice Projects"
            width={1200}
            height={200}
            className={`${styles.logo} ${styles.mobileLogo}`}
            priority
            ref={handleLogoRef}
            onLoad={handleLogoLoad}
          />
        )}
      </div>

      <nav ref={navRef} className={styles.splashNav}>
        <button
          type="button"
          className={styles.splashNavButton}
          onClick={() => {
            const logoAtTop = hasTriggered.current
            // Hidden in the same frame the header logo appears in its place.
            if (onStudioClick(logoAtTop) && logoAtTop) gsap.set(logoRef.current, {autoAlpha: 0})
          }}
        >
          Studio
        </button>
      </nav>
    </>
  )
}