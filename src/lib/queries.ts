import {defineQuery} from 'next-sanity'

export const HOMEPAGE_QUERY = defineQuery(`
  *[_type == "project" && defined(slug.current) && count(gallery) > 0] | order(orderRank) {
    _id,
    title,
    "slug": slug.current,
    featuredImages {
      primaryImage,
      primaryImageKey,
      images[] {
        _key,
        image {
          asset-> {
            _id,
            url,
            metadata { dimensions }
          }
        },
        alt,
        x,
        y,
        width,
        zIndex
      }
    }
  }
`)

export const PROJECT_QUERY = defineQuery(`
  *[_type == "project" && slug.current == $slug][0] {
    _id,
    title,
    "slug": slug.current,
    description,
    "seoDescription": pt::text(description),
    "ogImage": coalesce(
      gallery[0].images[0].image.asset->url,
      featuredImages.images[0].image.asset->url
    ),
    photographer,
    press[] {
      _key,
      publication,
      url,
      "fileUrl": file.asset->url
    },
    gallery[] {
      _key,
      images[] {
        _key,
        image {
          asset-> {
            _id,
            url,
            metadata { dimensions }
          }
        },
        alt,
        x,
        y,
        width,
        zIndex
      }
    }
  }
`)

// Lightweight ordered list used for "Next Project" navigation.
export const PROJECT_NAV_QUERY = defineQuery(`
  *[_type == "project" && defined(slug.current) && count(gallery) > 0] | order(orderRank) {
    title,
    "slug": slug.current
  }
`)

export const PROJECT_SLUGS_QUERY = defineQuery(`
  *[_type == "project" && defined(slug.current)] {
    "slug": slug.current
  }
`)

export const SETTINGS_QUERY = defineQuery(`
  *[_type == "siteSettings"][0] {
    siteTitle,
    logo {
      asset-> { url }
    },
    logoMobile {
      asset-> { url }
    },
    landingMode,
    landingImages[] {
      asset-> {
        _id,
        url,
        originalFilename,
        metadata { dimensions }
      }
    },
    curatedPoolImages[] {
      asset-> {
        _id,
        url,
        originalFilename,
        metadata { dimensions }
      }
    }
  }
`)

// Gallery slides of two or three images. The homepage splash shows the one
// a pool image appears on, exactly as in the gallery.
export const SPLASH_SLIDES_QUERY = defineQuery(`
  *[_type == "project" && defined(slug.current) && count(gallery) > 0]
    .gallery[count(images) >= 2 && count(images) <= 3] {
      images[] {
        x,
        y,
        width,
        zIndex,
        "ref": image.asset._ref,
        "url": image.asset->url,
        "filename": image.asset->originalFilename,
        "dimensions": image.asset->metadata.dimensions { width, height }
      }
    }
`)

export const STUDIO_QUERY = defineQuery(`
  *[_type == "studioInfo"][0] {
    headline,
    description,
    studioImage {
      asset-> {
        _id,
        url,
        metadata { dimensions }
      }
    },
    studioImageCaption,
    sections[] {
      _key,
      title,
      content[] {
        ...,
        markDefs[] {
          ...,
          _type == "fileLink" => {
            "url": file.asset->url
          }
        }
      }
    },
    footerLocations,
    email,
    instagramUrl
  }
`)