import type {Metadata} from 'next'
import {sanityFetch} from '@/lib/sanity'
import {HOMEPAGE_QUERY, SETTINGS_QUERY, STUDIO_QUERY} from '@/lib/queries'
import {HomeClient} from '@/components/HomeClient'

/**
 * /about — the same page as the homepage, opened on the Studio panel.
 * Gives the Studio panel its own shareable URL. (/studio is taken by
 * the Sanity Studio.)
 */
export async function generateMetadata(): Promise<Metadata> {
  const {data: studio} = await sanityFetch({query: STUDIO_QUERY, stega: false})
  const image = studio?.studioImage?.asset?.url

  return {
    title: 'Studio',
    alternates: {canonical: '/about'},
    openGraph: {
      title: 'Studio — Nice Projects',
      images: image ? [{url: `${image}?w=1200&h=630&fit=crop&auto=format`}] : undefined,
    },
  }
}

export default async function AboutPage() {
  const [{data: settings}, {data: projects}, {data: studio}] = await Promise.all([
    sanityFetch({query: SETTINGS_QUERY}),
    sanityFetch({query: HOMEPAGE_QUERY}),
    sanityFetch({query: STUDIO_QUERY}),
  ])

  return (
    <HomeClient settings={settings} projects={projects} studio={studio} initialView="studio" />
  )
}
