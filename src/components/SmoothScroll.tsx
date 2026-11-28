'use client'

import {useEffect} from 'react'
import {startPageScroll} from '@/lib/smoothScroll'

/** Turns on smooth scrolling for the window (see lib/smoothScroll). */
export function SmoothScroll() {
  useEffect(() => startPageScroll(), [])
  return null
}
