import {StarIcon} from '@sanity/icons'
import {defineArrayMember, defineField, defineType} from 'sanity'

import {CanvasFeaturedInput} from './CanvasInput'

/**
 * featuredImagesType
 *
 * The homepage composition for a project.
 * Same canvas positioning system as gallery slides, but includes
 * a `primaryImage` field so the editor can choose which image
 * the project title anchors beneath.
 *
 * Uses CanvasFeaturedInput as a custom input component which
 * adds a "Set as primary" button to the controls panel and
 * a green "TITLE" badge on the primary image in the canvas.
 *
 * The primary image is stored by key (`primaryImageKey`) so it stays
 * attached to the same image when images are reordered. `primaryImage`
 * (an index) is kept in sync for older deployments of the site.
 */
export const featuredImagesType = defineType({
  name: 'featuredImages',
  title: 'Featured Images',
  type: 'object',
  icon: StarIcon,
  fields: [
    defineField({
      name: 'images',
      title: 'Images',
      type: 'array',
      of: [defineArrayMember({type: 'positionedImage'})],
      validation: (rule) => rule.min(1).max(3),
      description: '1–3 images for the homepage layout, freely positioned on the canvas.',
    }),
    defineField({
      name: 'primaryImageKey',
      title: 'Primary Image',
      type: 'string',
      description: 'Set with the "Set as primary" button on the canvas.',
      hidden: true,
    }),
    defineField({
      name: 'primaryImage',
      title: 'Primary Image Index (legacy)',
      type: 'number',
      description: 'Kept in sync with the primary image above for older versions of the site.',
      initialValue: 0,
      hidden: true,
      validation: (rule) => rule.min(0).max(2).integer(),
    }),
  ],
  components: {
    input: CanvasFeaturedInput as any,
  },
})
