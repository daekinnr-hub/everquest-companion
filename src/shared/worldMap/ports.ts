// shared/worldMap/ports.ts — the World map's Ports layer (owner, 2026-12-04: "the world map needs DRU and
// WIZ ports (chip/button at the top for Show Ports)"). Pure.
//
// THE DATA IS THE CLOSEST PORT CARD'S: main's port table (`main/zonePorts.ts`: every druid and wizard spell
// whose effect line names the zone it lands in, from the spell corpus, kept only when the player's own
// client spell file carries the spell, `portsInClient`), pulled once per EverQuest folder
// (`maps/zonePortsPull.ts`). Item ports are left out: the owner asked for druid and wizard ports. A zone
// the map does not draw (out of era) shows no mark, so a Kunark landing (Ring of the Combines, Wind of the
// North) appears with Kunark. When a spell itself becomes learnable in EQ Legends is not in the data: the
// table says only that the client carries it.

import type { ZonePort } from '../zoneTravel'

export type PortClass = 'druid' | 'wizard'

export const PORT_CLASSES: readonly PortClass[] = ['druid', 'wizard']

export const PORT_CLASS_LABEL: Readonly<Record<PortClass, string>> = { druid: 'Druid', wizard: 'Wizard' }

/** One port spell that lands in a zone. */
export interface PortCast {
  spell: string
  /** the caster level the spell's class line states */
  level?: number
  /** the whole group goes (a circle, a portal), not the caster alone */
  group: boolean
}

/** The ports that land in one zone, per class, cheapest first, and the hover naming them. */
export interface PortsHere {
  druid: PortCast[]
  wizard: PortCast[]
  /** "Druid: Ring of Commons (L19), Circle of Commons (L29, group) · Wizard: ..." */
  title: string
}

const byLevel = (a: PortCast, b: PortCast): number => (a.level ?? 99) - (b.level ?? 99) || a.spell.localeCompare(b.spell)

/** "Ring of Commons (L19)", "Circle of Commons (L29, group)" */
export function portCastText(c: PortCast): string {
  const bits = [...(c.level === undefined ? [] : [`L${String(c.level)}`]), ...(c.group ? ['group'] : [])]
  return bits.length === 0 ? c.spell : `${c.spell} (${bits.join(', ')})`
}

/** One class's line: "Ring of Commons (L19), Circle of Commons (L29, group)". */
export const portLine = (casts: readonly PortCast[]): string => casts.map(portCastText).join(', ')

function titleOf(p: Omit<PortsHere, 'title'>): string {
  return PORT_CLASSES.filter((c) => p[c].length > 0)
    .map((c) => `${PORT_CLASS_LABEL[c]}: ${portLine(p[c])}`)
    .join(' · ')
}

/** Zone stem -> the druid and wizard ports that land there, for the zones the map draws. */
export function worldPorts(ports: readonly ZonePort[], drawn: (zone: string) => boolean): Map<string, PortsHere> {
  const acc = new Map<string, { druid: Map<string, PortCast>; wizard: Map<string, PortCast> }>()
  for (const p of ports) {
    if (p.via === 'item' || !drawn(p.zone)) continue
    let here = acc.get(p.zone)
    if (here === undefined) acc.set(p.zone, (here = { druid: new Map(), wizard: new Map() }))
    // A renamed spell is named as the game names it now (`ZonePort.gameName`, the 2026-12-15 Kunark port renames).
    if (!here[p.via].has(p.spell)) here[p.via].set(p.spell, { spell: p.gameName ?? p.spell, ...(p.level === undefined ? {} : { level: p.level }), group: p.group })
  }
  const out = new Map<string, PortsHere>()
  for (const [zone, here] of acc) {
    const casts = { druid: [...here.druid.values()].sort(byLevel), wizard: [...here.wizard.values()].sort(byLevel) }
    out.set(zone, { ...casts, title: titleOf(casts) })
  }
  return out
}

/** The zone has a port of one of these classes (none picked: any port). */
export function hasPort(here: PortsHere | undefined, classes: readonly PortClass[]): boolean {
  if (here === undefined) return false
  return (classes.length === 0 ? PORT_CLASSES : classes).some((c) => here[c].length > 0)
}
