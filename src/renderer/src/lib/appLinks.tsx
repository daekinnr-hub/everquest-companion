// appLinks — the app router's openers that are published by CONTEXT, mounted as one element.
//
// Three doors are reached from too many places to thread as props: a spell name's drilldown
// (`lib/spellLink.tsx`, which carries the argument), a link into the Tradeskills section
// (`lib/tradeskillLink.tsx`) and a faction's name opening the Factions tab
// (`lib/factionLink.tsx`), and a quest name opening the Quests tab (`lib/questPageLink.tsx`).
// App.tsx mounts this one provider where it used to mount the spell one, so a new context door
// costs that file no lines (it sits at its measured ceiling).

import { useCallback, type JSX, type ReactNode } from 'react'
import type { AppRouting } from '../appRouting'
import { askMotesSection } from '../features/loot/lootSection'
import { FactionLinkProvider } from './factionLink'
import { MapZoneContext } from './mapZoneLink'
import { MotesLinkContext } from './motesLink'
import { CurrenciesLinkContext, pressCurrenciesPlace } from './currenciesLink'
import { PetsLinkProvider } from './petsLink'
import { PrefsLinkContext, type OpenPrefsSection } from './prefsLink'
import { QuestPageLinkProvider } from './questPageLink'
import { SpellLinkProvider } from './spellLink'
import { TradeskillLinkProvider } from './tradeskillLink'

/** Every spell name, tradeskill link and faction link below this is live. The values are the router's memoized openers. */
export function AppLinkProvider({ routing, openPrefs, children }: { routing: AppRouting; openPrefs: OpenPrefsSection; children: ReactNode }): JSX.Element {
  const { openViewBack } = routing
  const openPets = useCallback(() => openViewBack('pets'), [openViewBack])
  const openMotes = useCallback(() => {
    askMotesSection()
    openViewBack('loot')
  }, [openViewBack])
  const openCurrencies = useCallback(() => {
    pressCurrenciesPlace()
    openViewBack('inventory')
  }, [openViewBack])
  return (
    <SpellLinkProvider open={routing.openSpell}>
      <TradeskillLinkProvider open={routing.openTradeskills}>
        <FactionLinkProvider open={routing.openFactions}>
          <QuestPageLinkProvider open={routing.openQuestPage}>
            <PetsLinkProvider open={openPets}>
              {/* A zone name opening the Maps tab (an item card's "opens <zone>", lib/KeyPieceLine). */}
              <MapZoneContext.Provider value={routing.openMapZone}>
                {/* A section of Preferences (the Era menu's "Preferences > Expansions"). */}
                <PrefsLinkContext.Provider value={openPrefs}>
                  {/* The mote calculator (an item page's "Mote cost"). */}
                  <MotesLinkContext.Provider value={openMotes}>
                    {/* The Inventory tab's Currencies (an item page's "How many you have" for a currency). */}
                    <CurrenciesLinkContext.Provider value={openCurrencies}>{children}</CurrenciesLinkContext.Provider>
                  </MotesLinkContext.Provider>
                </PrefsLinkContext.Provider>
              </MapZoneContext.Provider>
            </PetsLinkProvider>
          </QuestPageLinkProvider>
        </FactionLinkProvider>
      </TradeskillLinkProvider>
    </SpellLinkProvider>
  )
}
