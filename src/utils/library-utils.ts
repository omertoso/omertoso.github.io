import {
  knowledgeTaxonomy,
  tagByName,
  type SubcategoryDef,
} from '../data/knowledge-taxonomy'
import { getSortedPosts, getTagList } from './content-utils'
import { getCategoryUrl, getSubcategoryUrl } from './url-utils'

export type LibrarySubcategory = SubcategoryDef & {
  count: number
  href: string
}

export type LibraryCategory = Omit<
  (typeof knowledgeTaxonomy)[number],
  'subcategories'
> & {
  count: number
  href: string
  subcategories: LibrarySubcategory[]
}

/**
 * Build the two-level knowledge directory from the post metadata.
 * A missing subcategory is surfaced as a build-time error so the directory
 * can never silently drop an article.
 */
export async function getLibraryTree(): Promise<LibraryCategory[]> {
  const posts = (await getSortedPosts()).filter((post) => post.data.draft !== true)
  const key = (category: string, subcategory: string) => `${category}\u0000${subcategory}`
  const counts = new Map<string, number>()
  const classifiedPosts = posts.map((post) => ({
    slug: post.slug,
    category: post.data.category ?? '',
    subcategory: post.data.subcategory ?? '',
  }))

  for (const post of classifiedPosts) {
    counts.set(key(post.category, post.subcategory), (counts.get(key(post.category, post.subcategory)) ?? 0) + 1)
  }

  const validCategoryNames = new Set(knowledgeTaxonomy.map((item) => item.name))
  const validPairs = new Set(
    knowledgeTaxonomy.flatMap((item) =>
      item.subcategories.map((sub) => key(item.name, sub.name)),
    ),
  )
  const unknown = classifiedPosts.filter(
    (post) =>
      !validCategoryNames.has(post.category) ||
      !validPairs.has(key(post.category, post.subcategory)),
  )
  if (unknown.length > 0) {
    throw new Error(
      `Unmapped posts in knowledge taxonomy: ${unknown
        .map((post) => `${post.slug} (${post.category || 'no category'} / ${post.subcategory || 'no subcategory'})`)
        .join(', ')}`,
    )
  }

  return knowledgeTaxonomy
    .map((category) => {
      const subcategories = category.subcategories
        .map((sub) => ({
          ...sub,
          count: counts.get(key(category.name, sub.name)) ?? 0,
          href: getSubcategoryUrl(category.name, sub.name),
        }))
        .filter((sub) => sub.count > 0)
      return {
        ...category,
        subcategories,
        count: subcategories.reduce((total, sub) => total + sub.count, 0),
        href: getCategoryUrl(category.name),
      }
    })
    .filter((category) => category.count > 0)
}

export async function getLibraryTags() {
  const tags = await getTagList()
  return tags.map((tag) => ({
    ...tag,
    description: tagByName.get(tag.name)?.description ?? '',
  }))
}
