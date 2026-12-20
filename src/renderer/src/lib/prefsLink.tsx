// prefsLink — the app's door into one section of Preferences, published by context (the unlockLink.tsx
// arrangement): the Era menu sits several components deep on a dozen tabs. App's `openSection`
// (appRouting.ts usePrefsRouting) is the one opener. Null where nothing publishes it (an overlay).

import { createContext, useContext } from 'react'

export type OpenPrefsSection = (section: string) => void

export const PrefsLinkContext = createContext<OpenPrefsSection | null>(null)

export function usePrefsLink(): OpenPrefsSection | null {
  return useContext(PrefsLinkContext)
}
