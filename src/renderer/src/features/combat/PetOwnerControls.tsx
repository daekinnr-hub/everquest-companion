import { createContext, useContext, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { SegmentView, SourceView } from '@shared/combat'
import { assignPets, editablePet, ownerChoices, readAssignments, saveAssignment } from '../../../../shared/petAssignments'
import { useRawPref } from './useCombatPrefs'

const OwnerMenu = createContext<((event: MouseEvent, pet: string) => void) | null>(null)

export function usePetMenu(row: SourceView) {
  const open = useContext(OwnerMenu)
  const pet = editablePet(row)
  return open && pet
    ? {
        title: 'Right-click to assign pet owner',
        onContextMenu: (event: MouseEvent) => open(event, pet)
      }
    : {}
}

export function usePetOwners(segment: SegmentView | undefined, self: string | null) {
  const [raw, write] = useRawPref('eq.combat.petOwners.v1')
  const saved = useMemo(() => readAssignments(raw), [raw])
  const visit = JSON.stringify([self, segment?.petSession ?? segment?.id])
  const rows = segment?.entities
  const entities = useMemo(() => assignPets(rows ?? [], saved, visit), [rows, saved, visit])
  function assign(pet: string, owner: string) {
    write(saveAssignment(saved, { visit, pet, owner }))
  }
  return { entities, rows, visit, assign }
}

type Controls = ReturnType<typeof usePetOwners>

export function PetOwnerControls({ value, children }: { value: Controls; children: ReactNode }) {
  const [menu, show] = useState<{
    x: number
    y: number
    pet: string
    visit: string
  } | null>(null)
  function open(event: MouseEvent, pet: string) {
    event.preventDefault()
    event.stopPropagation()
    show({ x: event.clientX, y: event.clientY, pet, visit: value.visit })
  }
  return (
    <OwnerMenu.Provider value={open}>
      {children}
      {menu?.visit === value.visit &&
        createPortal(
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 10000 }}
            onClick={() => show(null)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') show(null)
            }}
          >
            <div
              role="dialog"
              aria-label="Assign Pet Owner"
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                left: Math.max(0, Math.min(menu.x, window.innerWidth - 218)),
                top: Math.max(0, Math.min(menu.y, window.innerHeight - 230)),
                width: 210,
                maxWidth: '100vw',
                maxHeight: 'min(220px, 100vh)',
                overflow: 'auto',
                background: '#202334',
                color: '#fff',
                border: '1px solid #777b96',
                borderRadius: 5,
                padding: 8,
                boxSizing: 'border-box',
                fontSize: 12
              }}
            >
              <strong>Assign Pet Owner · {menu.pet}</strong>
              <div style={{ marginBottom: 5 }}>Applies to this zone visit</div>
              {['', '-', 'You', ...ownerChoices(value.rows ?? [])].map((name) => (
                <button
                  type="button"
                  key={name}
                  autoFocus={!name}
                  onClick={() => {
                    value.assign(menu.pet, name)
                    show(null)
                  }}
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: '4px 8px',
                    textAlign: 'left',
                    background: '#363b53',
                    color: 'inherit',
                    border: 0,
                    marginBottom: 2,
                    cursor: 'pointer'
                  }}
                >
                  {name === '-' ? 'Leave unassigned' : name || 'Use automatic detection'}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </OwnerMenu.Provider>
  )
}

export function OwnerTotal({ name, rank, collapsed, toggle }: { name: string; rank: number; collapsed: boolean; toggle?: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={!collapsed}
      disabled={!toggle}
      onClick={toggle}
      style={{
        position: 'relative',
        minWidth: 0,
        textAlign: 'left',
        fontSize: 12,
        fontWeight: 700,
        color: 'inherit',
        cursor: toggle ? 'pointer' : 'default',
        background: 'transparent',
        border: 0,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        padding: '0 6px'
      }}
    >
      {collapsed ? '▸' : '▾'} {rank}. {name} Total
    </button>
  )
}
