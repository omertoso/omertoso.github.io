import rawTaxonomy from './knowledge-taxonomy.json'

export type SubcategoryDef = {
  name: string
  slug: string
  description: string
}

export type CategoryDef = {
  slug: string
  name: string
  kicker: string
  description: string
  icon: string
  subcategories: SubcategoryDef[]
}

export type TagDef = {
  name: string
  description: string
}

export const knowledgeTaxonomy = rawTaxonomy.categories as CategoryDef[]
export const knowledgeTags = rawTaxonomy.tags as TagDef[]

export const categoryBySlug = new Map(knowledgeTaxonomy.map((item) => [item.slug, item]))
export const categoryByName = new Map(knowledgeTaxonomy.map((item) => [item.name, item]))
export const tagByName = new Map(knowledgeTags.map((item) => [item.name, item]))
export const tagOrder = new Map(knowledgeTags.map((item, index) => [item.name, index]))

export function findCategoryDef(value: string): CategoryDef | undefined {
  return categoryBySlug.get(value) ?? categoryByName.get(value)
}

export function findSubcategoryDef(
  category: CategoryDef,
  value: string,
): SubcategoryDef | undefined {
  return category.subcategories.find((item) => item.name === value || item.slug === value)
}
