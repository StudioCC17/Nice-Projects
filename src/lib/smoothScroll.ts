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

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** A slow, eased glide down the page that stays perfectly smooth on phones.
 *
 *  Scrolling the window from script a step per frame makes fixed elements
 *  (the shrinking logo) shake in iPhone Safari, which draws the scroll and
 *  those elements out of step, and its bars resize part-way. So on touch
 *  screens nothing scrolls while it moves: the page's content slides up as
 *  a browser-run animation (Web Animations, on the graphics chip, smooth
 *  even while the page is busy, and drawn ahead so nothing shows blank).
 *  At the end the real scroll position is set in the same frame the slide
 *  is removed, so nothing on screen changes. A touch, wheel or key press
 *  part-way hands over at once from where it got to.
 *  With Lenis (mouse and trackpad), Lenis glides as usual.
 *
 *  `content` is everything that scrolls with the page; fixed elements must
 *  not be inside it (a transform would carry them along). */
export function glideDown(top: number, duration: number, content: HTMLElement[]) {
  if (page) {
    page.resize()
    page.scrollTo(top, {duration, easing: easeInOutCubic, force: true})
    return
  }
  const from = window.scrollY
  const distance = top - from
  if (Math.abs(distance) < 1 || !content.length) return
  if (typeof content[0].animate !== 'function') {
    window.scrollTo({top, behavior: 'smooth'})
    return
  }
  const anims = content.map((el) =>
    el.animate([{transform: 'translate3d(0px, 0px, 0px)'}, {transform: `translate3d(0px, ${-distance}px, 0px)`}], {
      duration: duration * 1000,
      easing: 'cubic-bezier(0.65, 0, 0.35, 1)', // ease in and out (cubic)
      fill: 'forwards',
    }),
  )
  let finished = false
  const events = ['touchstart', 'wheel', 'keydown'] as const
  const finish = (atEnd: boolean) => {
    if (finished) return
    finished = true
    events.forEach((e) => window.removeEventListener(e, interrupt))
    // How far the content has slid: all the way, or (interrupted) as far as
    // it had got, read from the animation's current value.
    let moved = distance
    if (!atEnd) {
      const m = new DOMMatrixReadOnly(getComputedStyle(content[0]).transform)
      moved = -m.m42
    }
    // Same frame: scroll to where the content has slid to, and remove the
    // slide, so what's on screen stays exactly where it is.
    window.scrollTo({top: from + moved, behavior: 'instant'})
    anims.forEach((a) => a.cancel())
  }
  const interrupt = () => finish(false)
  anims[0].onfinish = () => finish(true)
  events.forEach((e) => window.addEventListener(e, interrupt, {passive: true}))
}

/** A gentle glide back to the top of the page: eased in and out, a little
 *  longer the further down you are (0.8–1.6s). Touch screens use the
 *  browser's own smooth scroll, which keeps fixed elements steady. */
export function glideToTop() {
  if (page) {
    page.resize()
    page.scrollTo(0, {duration: Math.min(1.6, 0.8 + window.scrollY / 8000), easing: easeInOutCubic, force: true})
  } else window.scrollTo({top: 0, behavior: 'smooth'})
}
