import type {Metadata} from 'next'
import {sanityFetch} from '@/lib/sanity'
import {HOMEPAGE_QUERY, SETTINGS_QUERY, STUDIO_QUERY} from '@/lib/queries'
import {HomeClient} from '@/components/HomeClient'

export async function generateMetadata(): Promise<Metadata> {
  const {data: settings} = await sanityFetch({query: SETTINGS_QUERY, stega: false})
  const image = settings?.landingImages?.[0]?.asset?.url

  return {
    openGraph: image ? {images: [{url: `${image}?w=1200&h=630&fit=crop&auto=format`}]} : undefined,
  }
}

export default async function HomePage() {
  const [{data: settings}, {data: projects}, {data: studio}] = await Promise.all([
    sanityFetch({query: SETTINGS_QUERY}),
    sanityFetch({query: HOMEPAGE_QUERY}),
    sanityFetch({query: STUDIO_QUERY}),
  ])

  return <HomeClient settings={settings} projects={projects} studio={studio} />
}
