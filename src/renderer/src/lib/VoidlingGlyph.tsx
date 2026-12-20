// lib/VoidlingGlyph.tsx — THE ONE VOIDLING ICON: a red portal, as voidlings are red in game. Raid Targets drew it
// first (owner-approved mockup, 2026-12-11); the zone map and the World map wear it too (owner, 2026-12-12: "lets use
// the same red icon we use on the raid targets on the map for the voidling").

import type { JSX } from 'react'

/** The side of the square the shape is drawn in. */
export const VOIDLING_BOX = 24

/** The portal alone, for a caller already inside an svg: a deep crimson body inside a lighter red ring. `hollow` darkens the body, `dashed` breaks the ring. */
export function VoidlingShape({ hollow = false, dashed = false }: { hollow?: boolean; dashed?: boolean }): JSX.Element {
  return (
    <>
      <ellipse cx="12" cy="12" rx="7.5" ry="10" fill={hollow ? '#4a0a16' : 'rgba(140,16,38,0.75)'} stroke="#e05a6b" strokeWidth="1.8" strokeDasharray={dashed ? '4 2.4' : undefined} />
      <path d="M12 6.2c-2.6 0-3.7 2.6-2.3 4.3 1.3 1.6 4.4 1.2 4.2 3.6-.2 2-2.7 2.6-4 1.3" fill="none" stroke="#ffc2ca" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.2" fill="#fff" />
    </>
  )
}

export function VoidlingGlyph({ size }: { size: number }): JSX.Element {
  return (
    <svg viewBox={`0 0 ${String(VOIDLING_BOX)} ${String(VOIDLING_BOX)}`} width={size} height={size} aria-hidden="true" style={{ display: 'block' }}>
      <VoidlingShape />
    </svg>
  )
}
