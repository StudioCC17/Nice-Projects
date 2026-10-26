import type {Metadata} from 'next'
import {notFound} from 'next/navigation'

import {client, sanityFetch} from '@/lib/sanity'
import {PROJECT_QUERY, PROJECT_SLUGS_QUERY, PROJECT_NAV_QUERY} from '@/lib/queries'
import {ProjectGallery} from '@/components/ProjectGallery'

interface ProjectPageProps {
  params: Promise<{slug: string}>
}

export async function generateStaticParams() {
  const slugs = await client.fetch(PROJECT_SLUGS_QUERY)
  return slugs.map((s: {slug: string}) => ({slug: s.slug}))
}

export async function generateMetadata({params}: ProjectPageProps): Promise<Metadata> {
  const {slug} = await params
  const {data: project} = await sanityFetch({query: PROJECT_QUERY, params: {slug}, stega: false})
  if (!project) return {}

  const description = project.seoDescription
    ? project.seoDescription.slice(0, 200).trim()
    : undefined

  return {
    title: project.title,
    description,
    alternates: {canonical: `/projects/${slug}`},
    openGraph: {
      title: `${project.title} — Nice Projects`,
      description,
      type: 'article',
      images: project.ogImage
        ? [{url: `${project.ogImage}?w=1200&h=630&fit=crop&auto=format`}]
        : undefined,
    },
  }
}

export default async function ProjectPage({params}: ProjectPageProps) {
  const {slug} = await params

  const [{data: project}, {data: allProjects}] = await Promise.all([
    sanityFetch({query: PROJECT_QUERY, params: {slug}}),
    sanityFetch({query: PROJECT_NAV_QUERY}),
  ])

  if (!project) notFound()

  const currentIndex = allProjects.findIndex((p: {slug: string}) => p.slug === slug)
  const nextProject =
    currentIndex !== -1 && currentIndex < allProjects.length - 1
      ? allProjects[currentIndex + 1]
      : allProjects[0]

  return (
    <ProjectGallery
      project={project}
      nextProject={nextProject ? {title: nextProject.title, slug: nextProject.slug} : null}
    />
  )
}
