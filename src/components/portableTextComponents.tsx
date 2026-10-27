import {createContext, useContext} from 'react'
import type {PortableTextComponents} from '@portabletext/react'

/**
 * A link can't contain another link. When text carries both marks (e.g. a
 * press credit with a PDF and a web link), the browser splits the nested
 * <a> apart, the page no longer matches what React rendered, and React
 * throws a hydration error (#418) and rebuilds the page. So any link inside
 * another renders as plain text; the outer link wins.
 */
const InsideLink = createContext(false)

function Anchor(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (useContext(InsideLink)) return <>{props.children}</>
  return (
    <InsideLink.Provider value={true}>
      <a {...props} />
    </InsideLink.Provider>
  )
}

/**
 * portableTextComponents
 *
 * Shared serialiser config for all PortableText rendering on the site.
 * Handles the two annotation types declared in `infoSectionType`:
 *
 *  - link:     a standard external / mailto / tel URL
 *  - fileLink: an uploaded file (PDF), used for press downloads
 *
 * The `fileLink` handler expects the file URL to have been resolved in the
 * GROQ query and projected onto the annotation as `url` (see queries note).
 */
export const portableTextComponents: PortableTextComponents = {
  marks: {
    link: ({value, children}) => {
      // Stray spaces pasted into the URL field (sometimes saved encoded as
      // %20, e.g. "mailto:%20info@…") break mailto: links.
      const href = (value?.href ?? '').trim().replace(/^mailto:(?:\s|%20)+/i, 'mailto:')
      const isExternal = /^https?:\/\//i.test(href)

      return (
        <Anchor
          href={href}
          {...(isExternal ? {target: '_blank', rel: 'noopener noreferrer'} : {})}
        >
          {children}
        </Anchor>
      )
    },

    fileLink: ({value, children}) => {
      const href = value?.url

      // No resolved URL (asset missing, or query not yet dereferencing the
      // file): render the text plainly rather than an empty, broken link.
      if (!href) return <>{children}</>

      return (
        <Anchor href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </Anchor>
      )
    },
  },
}