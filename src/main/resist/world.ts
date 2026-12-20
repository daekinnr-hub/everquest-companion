// The one shape left from the resist fold's small world: how old a mob is, and how sure we are.
// The fold itself, with the caster, debuff and melee bookkeeping that lived here, is the engine's
// now (`engine/crates/fold/src/modules/resist/`); the estimate and the snapshot still pass this
// fact around.

/** A mob's level, and how sure we are. `/con` is the game telling you; the catalog is the wiki. */
export interface MobLevelFact {
  /** What the estimator uses: the stated level, or a range's midpoint. */
  level: number
  lo: number
  hi: number
  from: 'con' | 'catalog'
}
