// EraFilterChip — THE ONE ERA CONTROL of every tab that lists gear, mobs or zones (owner, 2026-12-12: "all
// tabs that show gear or mobs need an expandable chip for era, so i can limit it, maybe i just started
// and i'm not in kunark and i didn't buy the expanasion etc"; requirements/expansions-era.md).
//
// Closed, it says what the tab lists: "Era: all", or the releases by name, filled amber, when one is left
// out. Open, a tick per release (this tab only), the tab's old "Current era" switch as "Also show what is
// not out yet" (its own stored setting, unchanged), and the way to Preferences > Expansions, which turns a
// release off on every tab (owner: "some sort of indicator to check preferences if they want to always
// disable kunark?"). The releases come from `shared/expansions.ts EXPANSIONS`, so a new one lists itself.
//
// The menu stays open while you tick (the Gear tab's Columns picker, the same shape).

import { useState, type JSX } from 'react'
import { Box, Chip, Divider, Link, Menu, Typography } from '@mui/material'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import { UNKNOWN_ERA, eraChoices, eraLimits, eraNames, eraSentence, newestMovable, type EraChoice } from '@shared/eraView'
import { expansionName } from '@shared/expansions'
import { eraBaseMoves, useEraOff, useEraView, type EraTab } from '../lib/useEraFilter'
import { usePrefsLink } from '../lib/prefsLink'
import { EraWarning } from './EraWarning'
import { PickerOption } from './PickerOption'

const FIXED_NOTE: Record<NonNullable<EraChoice['fixed']>, string> = {
  always: 'Always listed',
  everywhere: 'Off everywhere (Preferences)',
  last: 'The last one ticked stays on'
}

export interface EraFilterChipProps {
  tab: EraTab
  /** The tab's "Current era" switch, off: it lists what is not out yet too. */
  later: boolean
  /** Absent: the tab never had the switch, so the menu has no such row. */
  onLater?: (later: boolean) => void
  /** The switch's shipped value; the chip says so only when the tab lists more than that. */
  laterByDefault?: boolean
  /**
   * A second copy of the tab's chip on the same page (the Pet Den's Wish list and Exaltations repeat its Best in
   * slot chip, owner 2026-12-14): the same choice, its own test ids (`<tab>-<place>-era`).
   */
  place?: string
}

/** "Never want Kunark? Turn it off on every tab in Preferences > Expansions." */
function PrefsFoot({ choices, testId, onOpen }: { choices: readonly EraChoice[]; testId: string; onOpen: () => void }): JSX.Element {
  const open = usePrefsLink()
  const newest = newestMovable(choices)
  const name = newest?.x.chipLabel ?? 'an expansion'
  const where = 'Preferences > Expansions'
  return (
    <Typography variant="caption" component="div" sx={{ color: 'text.secondary', px: 2, py: 0.75, maxWidth: 300 }}>
      {newest?.fixed === 'everywhere' ? `${name} is off on every tab. Change it in ` : `Never want ${name}? Turn it off on every tab in `}
      {open === null ? (
        where
      ) : (
        <Link
          component="button"
          variant="caption"
          data-testid={`${testId}-prefs`}
          onClick={() => {
            onOpen()
            open('expansions')
          }}
          sx={{ verticalAlign: 'baseline' }}
        >
          {where}
        </Link>
      )}
    </Typography>
  )
}

export function EraFilterChip({ tab, later, onLater, laterByDefault = false, place }: EraFilterChipProps): JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const view = useEraView(tab, later)
  const [, setTicked] = useEraOff(tab)
  const choices = eraChoices(view, eraBaseMoves(tab))
  const limits = eraLimits(view)
  const testId = place === undefined ? `${tab}-era` : `${tab}-${place}-era`
  const close = (): void => setAnchor(null)
  return (
    <>
      <Chip
        size="small"
        data-testid={testId}
        data-limits={limits ? 'true' : undefined}
        data-later={later ? 'true' : undefined}
        label={
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
            {`Era: ${limits ? `${eraNames(view)}${view.off.has(UNKNOWN_ERA) ? ', known only' : ''}` : 'all'}${later && !laterByDefault ? ' + not out yet' : ''}`}
            <ArrowDropDownIcon sx={{ fontSize: 18, mr: -0.75 }} />
          </Box>
        }
        title={`Lists ${eraSentence(view)}. Click to choose.`}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        color={limits ? 'warning' : 'default'}
        variant={limits ? 'filled' : 'outlined'}
        onClick={(e) => {
          e.stopPropagation()
          setAnchor(e.currentTarget)
        }}
        sx={{ flexShrink: 0 }}
      />
      <EraWarning />
      <Menu open={anchor !== null} anchorEl={anchor} onClose={close} onClick={(e) => e.stopPropagation()} data-testid={`${testId}-menu`} slotProps={{ list: { dense: true } }}>
        {choices.map(({ x, ticked, fixed }) => (
          <PickerOption
            key={x.id}
            testId={`${testId}-${x.id}`}
            checked={ticked}
            label={expansionName(x)}
            note={fixed === undefined ? undefined : FIXED_NOTE[fixed]}
            disabled={fixed !== undefined}
            onClick={() => setTicked(x.id, !ticked)}
          />
        ))}
        <PickerOption
          testId={`${testId}-unknown`}
          checked={!view.off.has(UNKNOWN_ERA)}
          label="Unknown era"
          note="What the app cannot place in an expansion"
          onClick={() => setTicked(UNKNOWN_ERA, view.off.has(UNKNOWN_ERA))}
        />
        {onLater !== undefined && <Divider />}
        {onLater !== undefined && <PickerOption testId={`${testId}-later`} checked={later} label="Also show what is not out yet" onClick={() => onLater(!later)} />}
        <Divider />
        <PrefsFoot choices={choices} testId={testId} onOpen={close} />
      </Menu>
    </>
  )
}
