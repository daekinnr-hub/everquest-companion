// lib/textWidth.ts: how wide a text draws in a font, off the page (a canvas measures it; nothing is laid
// out). Each answer is kept: the same names are asked for on every filter and sort.

let ctx: CanvasRenderingContext2D | null | undefined
const seen = new Map<string, number>()
const CAP = 20_000

/** `font` as CSS writes it: "14px Roboto, sans-serif". */
export function textWidth(text: string, font: string): number {
  const key = `${font}\n${text}`
  const hit = seen.get(key)
  if (hit !== undefined) return hit
  ctx ??= document.createElement('canvas').getContext('2d')
  if (ctx === null) return text.length
  if (ctx.font !== font) ctx.font = font
  const w = ctx.measureText(text).width
  if (seen.size >= CAP) seen.clear()
  seen.set(key, w)
  return w
}
