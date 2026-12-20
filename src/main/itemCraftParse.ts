// itemCraftParse.ts — the lines of an item page's `|playercrafted` field: how the item is itself
// made. itemLookupParse.ts `parseCraftRecipes` wraps it (the prose fallback; that file's header has
// the bulleted shapes); split out when the bulletless layout below made that file too long.
//
// A SECOND LAYOUT, measured on the 2026-12 cache (11 pages: eight Crystalline Silk pieces, Cured
// Silk Cloak, Halfling Stouters, Vodka): no bullets, the tradeskill link alone on its line with the
// trivial in bare parentheses, then `:`-led detail and ingredient lines:
//     [[:Tailoring]] (108)                  [[Skill Brewing|Brewing]] (135)
//     :'''Yield:''' ''Crystalline Silk Cloak'' x1    :'''Yield: Halfling Stouters x3'''
//     :In: [[Deluxe Sewing Kit]], [[Loom]]   :In: [[Brew Barrel]]
//     :*1 x [[Cloak Pattern]]               :: {{SmIcon|585}} 1 x [[Vodka]] - Crafted
// A bare line is a recipe heading only when its link names a tradeskill (`tradeskillOf`); a bare
// `[[Fletching]]` line with nothing under it (two arrow pages) is a recipe that lists no materials.

import type { ItemCraftRecipe } from '../shared/types'
import { tradeskillOf } from '../shared/tradeskills'
import { TRIVIAL_RE, bulletLines, firstLink } from './itemWikiLines'

/** The source list after an ingredient's link, past any parenthetical size or note: `(Med) - Bought`. */
const SOURCE_TAIL_RE = /^\s*(?:\([^()]*\)\s*)*-\s*(.+)$/

/** One `::` ingredient row's item, quantity and source list. Null when the row names no
 *  item — we never invent an ingredient. */
function parseIngredientRow(body: string): { name: string; qty?: number; sources?: string[] } | null {
  const link = firstLink(body)
  if (!link) return null
  const ing: { name: string; qty?: number; sources?: string[] } = { name: link.label }
  const qty = /(\d+)\s*x\s*\[\[/.exec(body)
  if (qty) ing.qty = Number(qty[1])
  // " - Bought, Dropped" trails the link; read it only AFTER the link so an item name
  // containing a dash can't be mistaken for the source list. A parenthetical may sit between
  // the two (`[[Platemail Helm]] (Med) - Bought`, `[[Pie Tin]] (returned) - Crafted`).
  const close = body.indexOf(']]')
  const tail = close >= 0 ? SOURCE_TAIL_RE.exec(body.slice(close + 2)) : null
  const sources = tail ? tail[1].split(',').map((s) => s.trim()).filter(Boolean) : []
  if (sources.length > 0) ing.sources = sources
  return ing
}

/** Attach an ingredient row to the open recipe. Its lead is `::` (Gnome Kabobs) or, on some
 *  forty pages of the 2026-11-20 cache, `**:` (Fleeting Quiver: `**: {{SmIcon|1006}} 1 x [[Aviak
 *  Egg Oil]] - Crafted`), `***` (Ethira's Poison Antidote), a bare `**1 x [[Item]]` (Shadow
 *  Silk) or `:*1 x [[Item]]` (Crystalline Silk Cloak). A starred lead is an ingredient only when a
 *  quantity follows it: `:*See [[Patchwork Armor]]` is a pointer to another page, not a material.
 *  With no recipe open the row's text is kept as prose instead (it is not an ingredient of
 *  anything we read). */
function readIngredientRow(line: string, cur: ItemCraftRecipe | null, leftovers: string[]): void {
  const body = line.replace(/^[*:]+\s*/, '').replace(/\{\{[^}]*\}\}/g, '').trim()
  if (!cur) {
    if (body) leftovers.push(body)
    return
  }
  const ing = parseIngredientRow(body)
  if (ing) cur.ingredients.push(ing)
}

/** An ingredient row's lead (see `readIngredientRow`). */
function isIngredientLine(line: string): boolean {
  return line.startsWith('::') || /^(?:\*{2,}|:\*+):?\s*(?:\{\{[^}]*\}\}\s*)?\d+\s*x\s*\[\[/.test(line)
}

const YIELD_RE = /^'''\s*Yield:\s*(.+?)\s*'''(?:\s*x\s*(\d+))?/i
const YIELD_LEAD_RE = /^'''\s*Yield:\s*/i
const COUNT_TAIL_RE = /^(.*?)\s*\bx\s*(\d+)?$/

/** A yield's words without markup: `{{SmIcon|n}}` dropped, `[[Page|Label]]` to its label, bold and italic quotes off. */
function yieldText(s: string): string {
  return s
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * What a yield line makes: `'''Yield: X''' xN`, the count inside the bold (`'''Yield: X x3'''`), the
 * name after it (`'''Yield:''' ''X'' x1`, `'''Yield:''' [[X]] x1`), or only a count (`'''Yield: '''
 * x 10`: the item itself). Null for a line that is not a yield.
 */
function yieldOf(body: string): { item?: string; qty?: number } | null {
  if (!YIELD_LEAD_RE.test(body)) return null
  const y = YIELD_RE.exec(body)
  const named = y === null ? '' : yieldText(y[1])
  if (y?.[2] && named !== '') return { item: named, qty: Number(y[2]) }
  const rest = yieldText(body.replace(YIELD_LEAD_RE, ''))
  const counted = COUNT_TAIL_RE.exec(rest)
  const item = (counted === null ? rest : counted[1]).trim()
  const qty = counted?.[2]
  return { ...(item === '' ? {} : { item }), ...(qty === undefined ? {} : { qty: Number(qty) }) }
}

/** A detail line of the open recipe, its lead already cut: a yield, or `In [[Container]]:` (`In: [[Brew
 *  Barrel]]`). True when it was one and the open recipe took it. */
function applyCraftDetail(body: string, cur: ItemCraftRecipe): boolean {
  const y = yieldOf(body)
  if (y !== null) {
    if (y.item !== undefined) cur.yieldItem = y.item
    if (y.qty !== undefined) cur.yieldQty = y.qty
    return true
  }
  const inCont = /^In:?\s+(.+?):?\s*$/i.exec(body)
  if (!inCont) return false
  cur.container = firstLink(inCont[1])?.label ?? inCont[1].replace(/:$/, '').trim()
  return true
}

/** A `**` detail line of the open recipe. Anything else, or any such line with no recipe open, is prose. */
function readCraftDetail(body: string, cur: ItemCraftRecipe | null, leftovers: string[]): void {
  if (cur && applyCraftDetail(body, cur)) return
  if (!cur && body) leftovers.push(body)
}

/** The no-skill combines a page names in words (the file header): the word, before any `(...)`. */
const NO_SKILL_RE = /^(Non[- ]?Tradeskill|No[- ]Skill Combine|Intermediate Quest Result)\b/i

/** A bare heading line's trivial: `[[:Tailoring]] (108)`. */
const BARE_TRIVIAL_RE = /^\[\[[^\]]+\]\]\s*\((\d+)\)/

/** A heading's tradeskill word, and whether the recipe stands only once a detail or a material follows it. */
interface HeadingSkill {
  word: string
  /** Named in words, not by link (`* Non-Tradeskill (Quest)`): alone, it states no recipe we can read. */
  tentative: boolean
}

/** The tradeskill word a heading line opens a recipe with, or null when it opens none (file header). */
function headingSkill(line: string, body: string): HeadingSkill | null {
  const link = firstLink(body)
  if (line.startsWith('*') && link !== null) return { word: link.label, tentative: false }
  if (line.startsWith('*')) {
    const word = NO_SKILL_RE.exec(body)?.[1]
    return word === undefined ? null : { word, tentative: true }
  }
  return link !== null && body.startsWith('[[') && tradeskillOf(link.label) !== undefined ? { word: link.label, tentative: false } : null
}

/** A new recipe from a heading line, or null when the line opens none. */
function recipeHeading(line: string): { recipe: ItemCraftRecipe; tentative: boolean } | null {
  const body = line.replace(/^\*+\s*/, '')
  const skill = headingSkill(line, body)
  if (skill === null) return null
  const recipe: ItemCraftRecipe = { tradeskill: skill.word, ingredients: [] }
  const tm = TRIVIAL_RE.exec(body) ?? (line.startsWith('*') ? null : BARE_TRIVIAL_RE.exec(body))
  if (tm) recipe.trivial = Number(tm[1])
  return { recipe, tentative: skill.tentative }
}

/** A recipe opened by a no-skill word stands only when the page states something of it: a yield, a container or a material. */
function statesSomething(recipe: ItemCraftRecipe): boolean {
  return recipe.ingredients.length > 0 || recipe.yieldItem !== undefined || recipe.container !== undefined
}

/**
 * The recipes a `|playercrafted` field states, and the lines no recipe took (the caller's prose
 * fallback). One `*` block per recipe (the tradeskill + its trivial), `** '''Yield: X''' xN`,
 * `** In [[Container]]:`, then `::` ingredient rows; or the bulletless layout above. A `*` bullet
 * with no link is a recipe only when it names a no-skill combine AND a yield, container or
 * material follows it (Dark Green Dye); `* Non-Tradeskill (Quest)` alone (Coin of Tash) is prose.
 */
export function readCraftRecipes(block: string): { recipes: ItemCraftRecipe[]; leftovers: string[] } {
  const recipes: ItemCraftRecipe[] = []
  const tentative = new Set<ItemCraftRecipe>()
  const leftovers: string[] = []
  let cur: ItemCraftRecipe | null = null

  for (const line of bulletLines(block)) {
    if (isIngredientLine(line)) {
      readIngredientRow(line, cur, leftovers)
      continue
    }
    if (line.startsWith('**')) {
      readCraftDetail(line.replace(/^\*+\s*/, ''), cur, leftovers)
      continue
    }
    // A `:`-led detail line belongs to the open recipe; anything else so led is prose.
    if (line.startsWith(':')) {
      if (!cur || !applyCraftDetail(line.replace(/^:+\s*/, ''), cur)) leftovers.push(line)
      continue
    }
    const heading = recipeHeading(line)
    if (heading !== null) {
      cur = heading.recipe
      recipes.push(cur)
      // Its words stay prose too, for a page where nothing follows them.
      if (heading.tentative) {
        tentative.add(cur)
        leftovers.push(line.replace(/^\*+\s*/, ''))
      }
      continue
    }
    if (!line.startsWith('*')) {
      leftovers.push(line)
      continue
    }
    cur = null
    const body = line.replace(/^\*+\s*/, '')
    if (body) leftovers.push(body)
  }

  return { recipes: recipes.filter((r) => !tentative.has(r) || statesSomething(r)), leftovers }
}
