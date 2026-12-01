import Lenis from 'lenis'
import {gsap} from '@/lib/motion'

// Smooth wheel and trackpad scrolling (Lenis), driven by GSAP's ticker so it
// runs in step with the site's animations. Touch devices keep native
// scrolling, and so does anyone who prefers reduced motion.

let page: Lenis | null = null

function wanted() {
  return (
    window.matchMedia('(pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function drive(lenis: Lenis) {
  const tick = (time: number) => lenis.raf(time * 1000)
  gsap.ticker.add(tick)
  return () => {
    gsap.ticker.remove(tick)
    lenis.destroy()
  }
}

/** Smooths the window's scroll. Returns a cleanup. */
export function startPageScroll() {
  if (!wanted()) return () => {}
  page = new Lenis({
    lerp: 0.1,
    autoRaf: false,
    // The Studio view scrolls in its own layer, with its own scroller.
    prevent: (node) => node.hasAttribute?.('data-studio-scroll'),
  })
  const stop = drive(page)
  return () => {
    stop()
    page = null
  }
}

/** Smooths a scrolling element (the Studio view). Returns it and a cleanup. */
export function startElementScroll(wrapper: HTMLElement, content: HTMLElement) {
  if (!wanted()) return {lenis: null, stop: () => {}}
  const lenis = new Lenis({wrapper, content, lerp: 0.1, autoRaf: false})
  return {lenis, stop: drive(lenis)}
}

/** Scrolls the window, smoothly or at once, through Lenis when it's running. */
export function scrollPageTo(top: number, {immediate = false} = {}) {
  if (page) {
    // The page may have just changed height (a view switch or a route
    // change), so measure again before jumping.
    page.resize()
    page.scrollTo(top, {immediate, force: true})
  }
  else window.scrollTo({top, behavior: immediate ? 'instant' : 'smooth'})
}

/** A gentle glide back to the top of the page: eased in and out, a little
 *  longer the further down you are (0.8–1.6s). */
export function glideToTop() {
  const duration = Math.min(1.6, 0.8 + window.scrollY / 8000)
  if (page) {
    page.resize()
    page.scrollTo(0, {
      duration,
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
      force: true,
    })
  } else window.scrollTo({top: 0, behavior: 'smooth'})
}
