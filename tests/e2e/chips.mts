/**
 * A filter chip's state, for every spec that presses one (src/renderer/src/components/FilterChip.tsx, and the
 * buttons of ViewToggle.tsx): pressed is `aria-pressed`. `null` while it is not mounted, never confused with off.
 */
import type { Page } from 'playwright-core'

export function chipOn(page: Page, selector: string): Promise<boolean | null> {
  return page.evaluate((s) => {
    const v = document.querySelector(s)?.getAttribute('aria-pressed')
    return v == null ? null : v === 'true'
  }, selector)
}

/** The chip's words, its count included; '' while it is not mounted. */
export function chipText(page: Page, selector: string): Promise<string> {
  return page.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? '', selector)
}
