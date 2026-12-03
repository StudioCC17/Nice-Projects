'use client'

import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react'
import Image from 'next/image'
import {gsap, useGSAP} from '@/lib/motion'
import {glideDown, glideToTop} from '@/lib/smoothScroll'
import styles from './LandingSplash.module.css'

/** A gallery slide one of the pool images appears on: each image's place as
 *  set in the Studio (percent of a 16:10 frame) and its shape. */
export type SplashSlide = Array<{src: string; x: number; y: number; w: number; z: number; aspect: number}>
const AUTHORED_ASPECT = 16 / 10 // the Studio's slide frame, as in the gallery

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
  slides?: SplashSlide[]
  // Coming back to the homepage scrolled down: start with the logo at the top
  startShrunk?: boolean
  // The Studio view is showing: scrolling there doesn't shrink the logo
  paused?: boolean
  onLogoShrunk: () => void
  onScrolledPast: () => void
  // Told whether the logo has shrunk to the top; returns whether it switched.
  onStudioClick: (logoAtTop: boolean) => boolean
}

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min
}

/** The height of 100svh in pixels: the screen with the browser's bars
 *  showing. Falls back to the window's height where svh isn't supported. */
function smallViewportHeight() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:0;height:100svh;visibility:hidden;pointer-events:none'
  document.body.appendChild(probe)
  const h = probe.offsetHeight
  probe.remove()
  return h || window.innerHeight
}

export function LandingSplash({logoUrl, logoMobileUrl, images, slides, startShrunk, paused, onLogoShrunk, onScrolledPast, onStudioClick}: LandingSplashProps) {
  const [imageLoaded, setImageLoaded] = useState(false)
  const sectionRef = useRef<HTMLDivElement>(null)
  const logoRef = useRef<HTMLDivElement>(null)
  const [logoLoaded, setLogoLoaded] = useState(false)
  // Only the logo that's displayed counts (the other is display: none).
  const handleLogoRef = useCallback((el: HTMLImageElement | null) => {
    // The logos are SVGs: no natural width to check, and decode() isn't
    // needed (and isn't reliable for them), so loaded is enough.
    if (el?.complete && el.getClientRects().length > 0) setLogoLoaded(true)
  }, [])
  const handleLogoLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget
    if (el.getClientRects().length > 0) setLogoLoaded(true)
  }, [])
  // Never leave the logo hidden if its load is somehow missed.
  useEffect(() => {
    const timer = setTimeout(() => setLogoLoaded(true), 2500)
    return () => clearTimeout(timer)
  }, [])
  const imageRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const hasTriggered = useRef(false)
  // Once at the top, the logo takes you back to the top of the page.
  const [shrunkHere, setLogoAtTop] = useState(false)
  const logoAtTop = shrunkHere || !!startShrunk

  // The group's box in vw/vh, and each image within it in percent of the box.
  const [splash, setSplash] = useState<{
    items: Array<{src: string; left: number; top: number; width: number; z: number}>
    width: number
    height: number
    top: number
    left: number
  } | null>(null)
  const loadedImages = useRef(new Set<number>())

  // Picked on the client only, so the server render and hydration agree.
  useEffect(() => {
    if (!images?.length) return
    let timer: ReturnType<typeof setTimeout> | undefined

    const place = () => {
      const W = window.innerWidth
      // The image is placed within the screen as it is with the browser's
      // bars showing (svh), so it's never under Safari's bottom bar.
      const H = smallViewportHeight()
      // A window with no size yet (opening, or not on screen) can't be laid out.
      if (!W || !H) return false
      const mobile = W <= 1024
      const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

      // On larger screens about three in four visits show the gallery slide
      // a pool image appears on, exactly as the gallery shows it (same
      // project, as the studio paired them). Otherwise a single pool image.
      // Phones always show one image, as the phone gallery does.
      let items: Array<{src: string; left: number; top: number; width: number; z: number}>
      let aspect: number
      const aspectOf = (img: (typeof images)[number]) => {
        const dims = img.asset.metadata?.dimensions
        return dims && dims.height > 0 ? dims.width / dims.height : 1
      }
      const group = !mobile && slides?.length && Math.random() < 0.75 ? pick(slides) : null

      if (group) {
        // Placed exactly as the gallery places a slide: the Studio's 16:10
        // frame at full window width, centred, moved or scaled down only if
        // an image would cross the margins (same margins as the gallery).
        const gap = Math.max(24, 0.025 * Math.min(W, H))
        const gapY = Math.max(gap, 64)
        const frameTop = (H - W / AUTHORED_ASPECT) / 2
        const boxes = group.map((img) => {
          const w = (img.w / 100) * W
          return {src: img.src, z: img.z, x: (img.x / 100) * W, y: frameTop + (img.y / 100) * (W / AUTHORED_ASPECT), w, h: w / img.aspect}
        })
        const bx = Math.min(...boxes.map((b) => b.x))
        const by = Math.min(...boxes.map((b) => b.y))
        const bw = Math.max(...boxes.map((b) => b.x + b.w)) - bx
        const bh = Math.max(...boxes.map((b) => b.y + b.h)) - by
        const scale = Math.min(1, (W - 2 * gap) / bw, (H - 2 * gapY) / bh)
        const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)
        const gw = bw * scale
        const gh = bh * scale
        const gl = clamp(bx + (bw - gw) / 2, gap, W - gap - gw)
        const gt = clamp(by + (bh - gh) / 2, gapY, H - gapY - gh)
        const groupItems = boxes.map((b) => ({
          src: b.src,
          left: ((b.x - bx) / bw) * 100,
          top: ((b.y - by) / bh) * 100,
          width: (b.w / bw) * 100,
          z: b.z,
        }))
        timer = setTimeout(() => {
          loadedImages.current.clear()
          setSplash({items: groupItems, width: (gw / W) * 100, height: (gh / H) * 100, top: (gt / H) * 100, left: (gl / W) * 100})
        })
        return true
      } else {
        const image = pick(images)
        aspect = aspectOf(image)
        items = [{src: image.asset.url, left: 0, top: 0, width: 100, z: 1}]
      }

      const padX = 0.03 * W
      // Phones keep more room above and below, clear of the browser's bars
      const padY = (mobile ? 0.08 : 0.05) * H

      // Size by share of the screen's area, from one of three bands chosen
      // evenly, so a visit can land small, medium or large whatever the
      // image's shape.
      const bands = mobile
        ? [[0.26, 0.33], [0.33, 0.41], [0.41, 0.51]]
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
      timer = setTimeout(() => {
        loadedImages.current.clear()
        setSplash({items, width: (w / W) * 100, height: (h / H) * 100, top: (top / H) * 100, left: (left / W) * 100})
      })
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
  }, [images, slides])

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
      if (!logoLoaded) return
      // Word by word, like the titles (or whole, for a logo we can't split)
      gsap.set(logoRef.current, {autoAlpha: 1})
      const words = [...(logoRef.current?.querySelectorAll<HTMLElement>('[data-logo-word]') ?? [])].filter(
        (el) => el.getClientRects().length,
      )
      gsap.fromTo(words, {autoAlpha: 0}, {autoAlpha: 1, duration: 0.4, stagger: 0.22})
    },
    {dependencies: [logoLoaded]},
  )

  // The shrink is a 0 → 1 progress. Each frame measures where the logo starts
  // and where the header logo sits (the shrunk logo lands exactly on it), so
  // a change mid-animation (window resize, a phone's address bar, the logo
  // loading late) is followed smoothly rather than ending in the wrong place.
  const shrink = useRef({progress: 0})
  // Where the logo ends up, fully shrunk: its scale, and how far it moves.
  const shrinkTarget = useCallback(() => {
    const el = logoRef.current
    if (!el) return null
    const width = el.offsetWidth
    const height = el.offsetHeight
    const top = parseFloat(getComputedStyle(el).top)
    const target = [...document.querySelectorAll<HTMLImageElement>('header img')]
      .find((img) => img.getClientRects().length)
      ?.getBoundingClientRect()
    // Fallback: the header logo's CSS sizes (40vw desktop, 60vw mobile) and top
    const mobile = window.innerWidth <= 1024
    const scale = target && width ? target.width / width : mobile ? 60 / 80 : 40 / 67
    const targetTop = target ? target.top : 10
    // Scaling is from the top edge, which starts at top - height / 2.
    return {el, scale, y: targetTop - top + height / 2}
  }, [])
  const applyShrink = useCallback(() => {
    const t = shrinkTarget()
    if (!t) return
    const p = shrink.current.progress
    gsap.set(t.el, {scale: 1 + (t.scale - 1) * p, y: t.y * p})
  }, [shrinkTarget])

  useEffect(() => {
    const el = logoRef.current
    window.addEventListener('resize', applyShrink)
    window.visualViewport?.addEventListener('resize', applyShrink)
    // The logo's height changes when its image loads.
    const observer = new ResizeObserver(applyShrink)
    if (el) observer.observe(el)
    return () => {
      window.removeEventListener('resize', applyShrink)
      window.visualViewport?.removeEventListener('resize', applyShrink)
      observer.disconnect()
    }
  }, [applyShrink])

  useGSAP(
    () => {
      if (!imageLoaded) return
      // One after another, as in the gallery.
      const imgs = gsap.utils.toArray<HTMLElement>('img', imageRef.current)
      gsap.to(imgs, {autoAlpha: 1, duration: 0.35, stagger: 0.3, delay: 1.2})
      // The Studio link follows just after the first image.
      gsap.to(navRef.current, {autoAlpha: 1, duration: 0.35, delay: 1.35})
    },
    {dependencies: [imageLoaded]},
  )

  const pausedRef = useRef(paused)
  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useLayoutEffect(() => {
    if (!startShrunk || hasTriggered.current) return
    hasTriggered.current = true
    shrink.current.progress = 1
    applyShrink()
    onLogoShrunk()
  }, [startShrunk, applyShrink, onLogoShrunk])

  const triggerShrink = useCallback(() => {
    if (hasTriggered.current || pausedRef.current) return
    hasTriggered.current = true
    // Run by the browser on the graphics chip (Web Animations), not a script
    // step per frame, so it stays perfectly smooth on phones even while the
    // page is busy, and in step with the content gliding past (smoothScroll).
    // At the end the same values are set for good and the animation removed,
    // in the same frame.
    const t = shrinkTarget()
    if (t && typeof t.el.animate === 'function') {
      const transform = (scale: number, y: number) =>
        `translate(-50%, -50%) translate3d(0px, ${y}px, 0px) scale(${scale}, ${scale})`
      const anim = t.el.animate([{transform: transform(1, 0)}, {transform: transform(t.scale, t.y)}], {
        duration: 900,
        delay: 100,
        easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)', // GSAP's default ease (power1.out)
        fill: 'forwards',
      })
      anim.onfinish = () => {
        shrink.current.progress = 1
        applyShrink()
        anim.cancel()
      }
    } else {
      gsap.to(shrink.current, {progress: 1, duration: 0.9, delay: 0.1, onUpdate: applyShrink})
    }
    setLogoAtTop(true)
    onLogoShrunk()
  }, [onLogoShrunk, applyShrink, shrinkTarget])

  const handleClick = useCallback(() => {
    triggerShrink()
    if (sectionRef.current) {
      const sectionHeight = sectionRef.current.offsetHeight
      // A slow, eased glide down to the projects. What slides is this
      // section and the project list after it; the logo and Studio link are
      // fixed and outside both, so they stay put.
      const list = sectionRef.current.parentElement?.querySelector<HTMLElement>('[data-project-list]')
      glideDown(sectionHeight, 1.4, list ? [sectionRef.current, list] : [sectionRef.current])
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
    // A scroll before this listener existed (while the page was loading)
    // still counts.
    handleScroll()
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
        {splash && (
          <div
            ref={imageRef}
            className={styles.imageWrapper}
            style={{
              width: `${splash.width}vw`,
              height: `${splash.height}svh`,
              top: `${splash.top}svh`,
              left: `${splash.left}vw`,
            }}
          >
            {splash.items.map((item, i) => {
              // Shown once every image of the group has loaded.
              const ready = (el: HTMLImageElement) => {
                el.decode()
                  .catch(() => {})
                  .then(() => {
                    loadedImages.current.add(i)
                    if (loadedImages.current.size === splash.items.length) setImageLoaded(true)
                  })
              }
              return (
                <img
                  key={item.src}
                  ref={(el) => {
                    if (el?.complete && el.naturalWidth > 0) ready(el)
                  }}
                  src={`${item.src}?w=1200&auto=format`}
                  alt=""
                  className={styles.image}
                  style={{left: `${item.left}%`, top: `${item.top}%`, width: `${item.width}%`, zIndex: item.z}}
                  onLoad={(e) => ready(e.currentTarget)}
                />
              )
            })}
          </div>
        )}
      </div>

      <div
        ref={logoRef}
        className={styles.logoWrapper}
        // Clicks pass through to the splash while the logo is large.
        style={logoAtTop ? {pointerEvents: 'auto'} : undefined}
        data-pointer={logoAtTop || undefined}
        onClick={logoAtTop ? glideToTop : undefined}
      >
        {logoUrl && (
          <LogoWords url={logoUrl} className={styles.desktopLogo} onRef={handleLogoRef} onLoad={handleLogoLoad} />
        )}
        {(logoMobileUrl || logoUrl) && (
          <LogoWords
            url={logoMobileUrl || logoUrl}
            className={styles.mobileLogo}
            onRef={handleLogoRef}
            onLoad={handleLogoLoad}
          />
        )}
      </div>

      <nav ref={navRef} className={styles.splashNav}>
        <button
          type="button"
          className={styles.splashNavButton}
          onClick={() => {
            // At the top, the header logo appears over it in the same frame.
            onStudioClick(hasTriggered.current)
          }}
        >
          Studio
        </button>
      </nav>
    </>
  )
}

// Where the gap between NICE and PROJECTS falls in each logo file (percent of
// its width, or of its height for the stacked mobile logo), measured from the
// SVGs. A logo not listed here fades in whole.
const LOGO_WORD_SPLITS: Record<string, {axis: 'x' | 'y'; at: number}> = {
  '2c19a28814eb35622b2f6399dcddeec54b07dcda': {axis: 'x', at: 34.2},
  '1a0863b1375cc1c049d66aba80fc51f48da808ba': {axis: 'y', at: 46.3},
}

/** The logo as two overlapping copies, each cropped to one word, so the
 *  words can fade in one after the other. */
function LogoWords({
  url,
  className,
  onRef,
  onLoad,
}: {
  url: string
  className: string
  onRef: (el: HTMLImageElement | null) => void
  onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => void
}) {
  const id = url.split('/').pop()?.split('-')[0] ?? ''
  const split = LOGO_WORD_SPLITS[id]
  const image = (style?: React.CSSProperties, extra = false) => (
    <Image
      src={url}
      alt={extra ? '' : 'Nice Projects'}
      aria-hidden={extra || undefined}
      width={1200}
      height={200}
      className={styles.logo}
      priority
      ref={onRef}
      onLoad={onLoad}
      data-logo-word
      style={style}
    />
  )
  if (!split) return <div className={className}>{image()}</div>
  const rest = 100 - split.at
  return (
    <div className={className} style={{position: 'relative'}}>
      {image({clipPath: split.axis === 'x' ? `inset(0 ${rest}% 0 0)` : `inset(0 0 ${rest}% 0)`})}
      {image(
        {
          position: 'absolute',
          inset: 0,
          clipPath: split.axis === 'x' ? `inset(0 0 0 ${split.at}%)` : `inset(${split.at}% 0 0 0)`,
        },
        true,
      )}
    </div>
  )
}
