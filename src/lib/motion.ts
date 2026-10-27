'use client'

import gsap from 'gsap'
import {useGSAP} from '@gsap/react'

/**
 * Shared GSAP setup. Every animation on the site goes through GSAP so they
 * share one ease and one clock, and prefers-reduced-motion is honoured in
 * one place.
 *
 * Elements GSAP fades in start hidden in CSS (opacity: 0), so nothing
 * flashes before the JavaScript runs. `autoAlpha` is used throughout: it
 * animates opacity and sets visibility: hidden at 0, so invisible elements
 * can't be clicked or tabbed to.
 */

gsap.registerPlugin(useGSAP)

export const EASE = 'power2.inOut'
export const EASE_OUT = 'power2.out'

gsap.defaults({ease: EASE, overwrite: 'auto'})

// Reduced motion: run every tween (and its delay) near-instantly rather
// than removing them, so the end states are still reached.
if (typeof window !== 'undefined') {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
  const apply = () => gsap.globalTimeline.timeScale(mq.matches ? 100 : 1)
  apply()
  mq.addEventListener('change', apply)
}

export {gsap, useGSAP}
