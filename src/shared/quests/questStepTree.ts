// shared/quests/questStepTree.ts — flat `QuestStep`s -> one quest's step tree (rules: questTemplate.ts).

import type { QuestEntry } from '../types'
import {
  addEdge,
  stepMarks,
  coinNode,
  consumes,
  gateMerged,
  gateKey,
  gateNode,
  itemKey,
  leafMetaFrom,
  leafNode,
  rewardQuestOf,
  sparseTemplate,
  stepNodeKind,
  type TemplateCtx,
  type TNode
} from './questTemplate'
import { foldProse, questLendMarks } from './questProse'
import { questCopyTaken, questMadeSince, questLaterNeed, questMergedGives, questNeedCount, questNewNeeds, questSameItemCounts, questStepsLinked, questWordedOtherWay } from './questSameItem'
import { questBackEdge, questBackRuns, questCameBack, questOwnKit } from './questCameBack'
import { questSpawnPairs } from './questSpawn'
import { questGotCount } from './questStatedCount'
import { foldAdvice } from './questStepRole'
import { questForItem, startedSubQuests, subQuestOf, subQuestTakes } from './questSubQuest'
import { questStepSayChains, questStepsWithAfterGives, type QuestAfterGive } from './questSayChain'
import { questAfterContainerCombines, questAfterNodes, questPlaceAfters, reaches } from './questAfterGivePlace'
import { questHailNpcs } from './questTalk'
import { questAddObserved, questAddPageWarns } from './questPageWarns'
import { noteYieldEdge, splitYields } from './questYieldSplit'
import { questPieceSteps, questRootStep } from './questRootStep'
import { questLinkOneOf } from './questOneOf'
import { questMarkSwap, questSwapSteps } from './questSwap'
import { questEndAfter, questEndSplit, questTreeEnd, syntheticRoot } from './questTreeRoot'
import { placePrereqs } from './questPrereqPlace'
import { isShortcutId, questGetsItself, questWithShortcuts } from './questShortcut'
import type { QuestDetail, QuestFactionGate, QuestSayLine, QuestStep } from './types'

const lower = (s: string): string => s.toLowerCase()

/** Node kinds no quest root is: a shared faction gate, another quest's node. */
const NO_ROOT = new Set(['gate', 'quest'])


class StepTree {
  readonly nodes = new Map<string, TNode>()
  readonly parented = new Set<string>()
  readonly leaves = new Map<string, TNode>()
  readonly gates = new Map<string, TNode>()
  readonly leafMeta = new Map<string, QuestStep>()
  /** where `chainLoose` hung each loose step (a spawn step's place, dropped once its NPC's steps wait on it) */
  readonly placedAt = new Map<TNode, TNode[]>()

  constructor(
    readonly page: string,
    readonly steps: QuestStep[],
    readonly ctx: TemplateCtx,
    readonly notes: ReadonlyMap<string, string[]> = new Map()
  ) {}

  /** the page's say lines: their NPCs, with its steps' NPCs, are whom a hail line can name (`hailsOf`); a wordless
   *  talk shows those to its NPC (`addSayChains`) */
  sayLines: readonly QuestSayLine[] = []
  /** a list of options (`QuestDetail.options`): no hand-in takes an item back from another */
  options = false

  /** each hand-in's follow-up talk step (questSayChain.ts `questStepsWithAfterGives`), by the follow-up's step id;
   *  placed by questAfterGivePlace.ts, never a loose step's next (`nextInPart`) */
  afters: ReadonlyMap<string, QuestAfterGive> = new Map()

  #npcNames: string[] | undefined

  /** A talk with no words, item or sub-quest whose line only says to hail or talk to NPCs: every NPC it names, among
   *  the quest's (questTalk.ts `questHailNpcs`, owner 2026-12-08). */
  hailsOf(s: QuestStep, kind: TNode['kind'], starts: readonly string[] | undefined): Pick<TNode, 'hails'> {
    if (kind !== 'talk' || s.npc === undefined || (s.say ?? '').trim() !== '' || (s.receives?.length ?? 0) > 0 || (starts?.length ?? 0) > 0) return {}
    this.#npcNames ??= [...new Set([...this.steps.flatMap((x) => x.npc ?? []), ...this.sayLines.flatMap((l) => l.npc ?? [])])]
    const hails = questHailNpcs(s.text, s.npc, this.#npcNames)
    return hails === undefined ? {} : { hails }
  }

  makeNodes(): void {
    const used = new Set<string>()
    for (const s of this.steps) {
      const n = this.subQuestStep(s) ?? this.makeNode(s, used)
      if (n) this.nodes.set(s.id, n)
      else this.lendMeta(s)
    }
    this.addSayChains()
    questAfterNodes(this.afters, this.nodes, this.parented)
    // the walkthrough's warnings and travel lead-ins on the steps they belong to (questPageWarns.ts)
    questAddPageWarns(this.steps, this.nodes, this.sayLines)
  }

  /** A talk with no words, no sub-quest and no hail list: the page's say lines to its NPC (questSayChain.ts). */
  addSayChains(): void {
    for (const [id, chain] of questStepSayChains(this.steps, (id) => this.nodes.get(id), this.sayLines)) {
      const n = this.nodes.get(id)
      if (n !== undefined) n.sayChain = chain
    }
  }

  /** A needs-only step: the first one naming an item lends that leaf its zone, how and NPC. */
  lendMeta(s: QuestStep): void {
    for (const need of s.needs ?? []) if (!this.leafMeta.has(lower(need.item))) this.leafMeta.set(lower(need.item), s)
  }

  /** A step is keyed by the item it gives, the first step giving it; the shortcut beside written steps never is. */
  stepKey(s: QuestStep, got: string | undefined, used: Set<string>): string {
    const byItem = got === undefined || got === '' || isShortcutId(s.id) ? undefined : itemKey(got)
    const key = byItem === undefined || used.has(byItem) ? 's:' + this.page + ':' + s.id : byItem
    used.add(key)
    return key
  }

  makeNode(s: QuestStep, used: Set<string>): TNode | undefined {
    const kind = stepNodeKind(s)
    if (kind === null) return undefined
    if (kind === 'gate' && s.gate) return this.gate(s.gate)
    const got = s.receives?.[0]
    const key = this.stepKey(s, got, used)
    const meta = kind === 'item' ? leafMetaFrom(s) : { zone: s.zone }
    const optional = this.optionalOf(s, kind)
    return {
      kind,
      key,
      page: this.page,
      item: got,
      npc: s.npc,
      say: s.say,
      text: s.text,
      stepId: s.id,
      ...optional,
      ...this.hailsOf(s, kind, optional.starts),
      container: s.container,
      gives: s.gives,
      ...(this.notes.has(s.id) ? { notes: this.notes.get(s.id) } : {}),
      ...((s.receives?.length ?? 0) > 1 ? { yields: s.receives } : {}),
      ...stepMarks(s),
      ...(s.group === undefined ? {} : { group: s.group }),
      ...(isShortcutId(s.id) ? { shortcut: true } : {}),
      ...meta,
      kids: []
    }
  }

  gate(g: QuestFactionGate): TNode {
    const key = gateKey(g, this.page)
    let n = this.gates.get(key)
    if (!n) this.gates.set(key, (n = gateNode(g, this.page)))
    // a gate named by the pack merges with the page's own: the node says where the name came from
    else Object.assign(n, gateMerged(n, g))
    return n
  }

  #taken: string[] | undefined
  #subs: NonNullable<ReturnType<typeof subQuestOf>>[] | undefined

  /** Every item a step of the quest hands over or tells the player to get, as the page spells it. */
  taken(): string[] {
    this.#taken ??= [...new Set(this.steps.flatMap((s) => [...(s.gives ?? []), ...(s.needs ?? [])].map((g) => g.item)))]
    return this.#taken
  }

  /**
   * "Quest for [[Shovel of Ponz]].": the line IS the sub-quest's node (questSubQuest.ts), the one the hand-in that takes
   * the item already draws, so the line links the sub-quest and reads done when its reward is held or it is done. Only
   * when a step of the quest takes the item and another quest's reward is its only way in. The node's key stays
   * `q:<sub-quest>`; a tick stored on the line's old `s:` node is an Old step. Its page place stays an order
   * (`orderSubQuests`, a count of 0: "Quest for the Soulfire first" still comes before Kill Hayle). Receiving only its
   * item, or a get needing only it, is the same line (`questForItem`). */
  subQuestStep(s: QuestStep): TNode | undefined {
    const item = questForItem(s, stepNodeKind(s), this.taken())
    if (item === undefined || rewardQuestOf(item, this.page, this.ctx) === undefined) return undefined
    const n = this.leaf(item)
    Object.assign(n, { text: s.text, stepId: s.id, ...(this.notes.has(s.id) ? { notes: this.notes.get(s.id) } : {}), ...stepMarks(s) })
    // placed by `orderSubQuests`, never as a loose step (`chainLoose`)
    this.parented.add(s.id)
    return n
  }

  /** "Quest for the Soulfire first": the line's page place stays an order (a count of 0, never a second input of X). */
  orderSubQuests(root: TNode): void {
    for (const s of this.steps) {
      const node = this.nodes.get(s.id)
      if (node?.kind !== 'quest' || node.stepId !== s.id) continue
      for (const t of this.actionTargets(s, root)) if (t !== node && !reaches(node, t)) addEdge(t, node, 0, false)
    }
  }

  /** The step's `optional`: the page's own, or a talk that starts a sub-quest (`startsSubQuest`), which also names the
   *  sub-quests it starts (`starts`: the talk rule hears each one's start talk, questTalk.ts). */
  optionalOf(s: QuestStep, kind: TNode['kind']): Pick<TNode, 'optional' | 'starts'> {
    const starts = kind === 'talk' ? this.startsSubQuest(s) : []
    if (starts.length > 0) return { optional: true, starts }
    return s.optional === true ? { optional: true } : {}
  }

  /** A talk getting and giving nothing that says to get a sub-quest of this quest from its giver: optional here. The
   *  sub-quests' pages; [] for any other step. */
  startsSubQuest(s: QuestStep): string[] {
    if (s.npc === undefined || (s.receives?.length ?? 0) > 0 || (s.gives?.length ?? 0) > 0 || (s.needs?.length ?? 0) > 0) return []
    this.#subs ??= this.taken().flatMap((item) => subQuestOf(item, this.page, this.ctx) ?? [])
    return startedSubQuests(s.text, s.npc, this.#subs)
  }

  /** A loose need a sub-quest in this tree takes ("Keep the broom and shovel that drop in Najena"): no input of the next
   *  hand-in; the line joins that sub-quest node's notes. True when one took it. */
  toSubQuest(item: string, s: QuestStep): boolean {
    const q = [...this.leaves.values()].find((t) => t.kind === 'quest' && subQuestTakes(t.quest === undefined ? undefined : this.ctx.catalog(t.quest), item))
    if (q === undefined) return false
    if (!(q.notes ?? []).includes(s.text)) q.notes = [...(q.notes ?? []), s.text]
    return true
  }

  leaf(item: string): TNode {
    let n = this.leaves.get(lower(item))
    if (n) return n
    n = leafNode(item, this.page, this.ctx)
    const meta = this.leafMeta.get(lower(item))
    if (meta && n.kind === 'item') Object.assign(n, leafMetaFrom(meta))
    this.leaves.set(lower(item), n)
    return n
  }

  /** X's producer for a consumer, and how many of `n` it is asked: the latest earlier step receiving X, else any other
   *  one, else a leaf. */
  source(item: string, consumer: QuestStep, n: number): [t: TNode, n: number, back?: boolean] {
    const makes = (s: QuestStep): boolean => s !== consumer && !!s.receives?.some((r) => lower(r) === lower(item))
    const before = this.steps.filter((s) => makes(s) && s.order < consumer.order)
    const made = before.length ? before[before.length - 1] : undefined
    const back = this.handedBack(item, consumer)
    // handed over after it was last made: it came back from that hand-in
    const again = back !== undefined && (!made || back.order > made.order)
    const producer = again ? back : (made ?? this.steps.find(makes))
    const node = producer && this.nodes.get(producer.id)
    if (!producer || !node) return [this.leaf(item), n]
    this.parented.add(producer.id)
    return again ? [node, questBackRuns(producer, item, n), true] : [node, n]
  }

  /**
   * Every source of X for a consumer, with how many each gives it: two or more steps getting X are side by side, each a
   * copy or another way to the one copy (questSameItem.ts); one source is `source`'s, as before.
   */
  sources(item: string, consumer: QuestStep, n: number): [t: TNode, n: number, back?: boolean][] {
    // as many hand-ins of X in a row as steps getting it: a copy each
    const own = questCopyTaken(this.steps, item, consumer, this.drawn)
    const copy = own && this.nodes.get(own.id)
    if (own !== undefined && copy !== undefined) {
      this.parented.add(own.id)
      return [[copy, n]]
    }
    const made = questMadeSince(this.steps, item, consumer, this.drawn)
    if (made.length < 2) return [this.source(item, consumer, n)]
    const counts = questSameItemCounts(made, consumer, n)
    return made.flatMap((p, i): [TNode, number][] => {
      const node = this.nodes.get(p.id)
      if (node === undefined) return []
      this.parented.add(p.id)
      return [[node, counts[i]]]
    })
  }

  /**
   * An earlier step hands X over after X was last made (or no step makes it), and this one takes the same copy
   * (questCameBack.ts: Burning Soul of the Pious goes to Lord Grimrot, comes back, goes to Luxio). That earlier hand-in is
   * X's producer, so X is needed once; any other hand-in of X takes a copy of its own. A hand-in worded as another way
   * ("Or give the Field Supplies to ...") is an alternative, not a run: it hands nothing back, and takes nothing back from
   * the hand-in before it.
   */
  handedBack(item: string, consumer: QuestStep): QuestStep | undefined {
    if (this.options || questWordedOtherWay(consumer.text)) return undefined
    const gave = this.steps.filter(
      (s) =>
        s.order < consumer.order &&
        this.nodes.get(s.id)?.kind !== 'gate' &&
        this.nodes.has(s.id) &&
        !questWordedOtherWay(s.text) &&
        !!s.gives?.some((g) => lower(g.item) === lower(item))
    )
    const last = gave.at(-1)
    return last !== undefined && questCameBack(last, consumer, item, (name) => this.ctx.items[name]) ? last : undefined
  }

  /** `node` takes `n` of `item`, from every step of the quest that gets it. */
  linkItem(s: QuestStep, node: TNode, item: string, n: number): void {
    for (const [src, m, back] of this.sources(item, s, n)) {
      if (back === true || node.kids.some((e) => e.t === src && e.back === true)) {
        questBackEdge(node, src, item, m)
        continue
      }
      // a step yielding two items (a kill dropping both) is one kid, not one per item
      addEdge(node, src, m, !(src.yields && src.yields.length > 1))
      noteYieldEdge(node, src, item, m)
    }
  }

  /** What the step uses and the player keeps, asked once: a tradeskill kit it combines in, and what the page says to have
   *  along and no step takes (`QuestStep.carry`). */
  linkKept(s: QuestStep, node: TNode): void {
    const along = (s.carry ?? []).map((item) => this.leaf(item))
    for (const t of along) addEdge(node, t)
    for (const e of node.kids) if (along.includes(e.t) || (s.kind === 'craft' && e.t.item !== undefined && questOwnKit(e.t.item))) e.once = true
  }

  wireKids(s: QuestStep): void {
    const node = this.nodes.get(s.id)
    if (!node || node.kind === 'gate') return
    const given = new Set((s.gives ?? []).map((g) => lower(g.item)))
    // a hand-in worded as another way ("Or give the Field Supplies to ...") of an item another step hands in is that one
    // copy's other way: an order, no copy of its own
    const otherWay = questWordedOtherWay(s.text)
    const oneCopy = (item: string): boolean =>
      otherWay && this.steps.some((t) => t !== s && !questWordedOtherWay(t.text) && !!t.gives?.some((g) => lower(g.item) === lower(item)))
    const link = (item: string, n: number): void => this.linkItem(s, node, item, oneCopy(item) ? 0 : n)
    for (const g of questMergedGives(s.gives)) link(g.item, g.count ?? 1)
    // a container lent to this combine is no copy of its own; a step taking one a combine gave back comes after it
    for (const g of questNewNeeds(this.steps, s, given)) link(g.item, questNeedCount(this.steps, g, s))
    this.linkKept(s, node)
    questAfterContainerCombines(this.steps, s, node, this.nodes)
    if (s.coin) addEdge(node, coinNode(s.coin, this.page))
    if (s.gate) addEdge(node, this.gate(s.gate))
  }
  /** The root step (the last piece when there are several) and the pieces; all marked parented. A step marked `end` (a
   *  trial's Currently Unknown, questTrials.ts) is no candidate: it becomes the root after them (`questEndAfter`). */
  pickRoots(rewards: Set<string>): { pieces: QuestStep[]; rootStep: QuestStep | undefined; late: boolean } {
    const { end, steps } = questEndSplit(this.steps, (s) => this.nodes.has(s.id))
    const found = questPieceSteps(steps, this.drawn, this.parented, rewards)
    const pieces = found.length > 1 ? found : []
    // a sub-quest's node is another quest's: never this one's root
    const last = questRootStep(steps.filter((s) => this.nodes.has(s.id) && !NO_ROOT.has(this.nodes.get(s.id)?.kind ?? 'gate')), rewards, (s) => this.afters.has(s.id))
    const rootStep = pieces.length ? pieces[pieces.length - 1] : last.step
    for (const p of [...pieces, ...(rootStep ? [rootStep] : [])]) this.parented.add(p.id)
    if (end !== undefined) return questEndAfter(end, pieces.length ? pieces : [rootStep], this.nodes, this.parented)
    return { pieces, rootStep, late: !pieces.length && last.late }
  }

  /** The next step of the same part with a node (a step of the same any-order group is skipped). */
  nextInPart(s: QuestStep, test: (t: QuestStep) => boolean): TNode | undefined {
    const own = this.nodes.get(s.id)
    const t = this.steps.find(
      (t) =>
        t.order > s.order &&
        t.part === s.part &&
        (s.group === undefined || t.group !== s.group) &&
        this.nodes.has(t.id) &&
        this.nodes.get(t.id) !== own &&
        // a hand-in's follow-up is placed by `placeAfters`, never a loose step's next
        !this.afters.has(t.id) &&
        test(t)
    )
    return t && this.nodes.get(t.id)
  }

  /** A step with a node that is no faction gate. */
  drawn = (s: QuestStep): boolean => this.nodes.has(s.id) && this.nodes.get(s.id)?.kind !== 'gate'
  /** An "Obtain X" line is forwarded only for what a later step does not already take: handed over (wired there), or
   *  needed (`questLaterNeed`: obtained, then used, is one X). */
  forwardNeeds(root: TNode): void {
    const given = new Set(this.steps.flatMap((s) => (s.gives ?? []).map((g) => lower(g.item))))
    for (const s of this.steps) {
      if (this.nodes.has(s.id)) continue
      const loose = (s.needs ?? []).filter((g) => !given.has(lower(g.item)) && !this.toSubQuest(g.item, s))
      if (!loose.length) continue
      const own = this.nextInPart(s, consumes)
      const target = own ?? root
      for (const g of loose) {
        const n = Math.max(0, (g.count ?? 1) - questLaterNeed(this.steps, s, g.item, this.drawn) - (own === undefined ? this.listedLater(s, g.item) : 0))
        if (n === 0) continue
        const [src, asked] = this.source(g.item, s, n)
        addEdge(target, src, asked)
        noteYieldEdge(target, src, g.item, asked)
        // the page's last line only gets an item ("Melatite x2"): what hangs on it is asked once, not once per copy
        const last = target.kind === 'item' ? target.kids.find((e) => e.t === src) : undefined
        if (last !== undefined) last.once = true
      }
    }
  }

  /** How many of X later lines list for the combine of their own part: a line before them that feeds no step of its part
   *  gets those same ones ("Collect a total of two Gem of the Void", then "2x Gem of the Void" for the armory box). */
  listedLater(s: QuestStep, item: string): number {
    const lists = (t: QuestStep): boolean => t.order > s.order && !this.nodes.has(t.id) && this.nextInPart(t, consumes) !== undefined
    return this.steps.filter(lists).reduce((sum, t) => sum + (t.needs ?? []).filter((g) => lower(g.item) === lower(item)).reduce((a, g) => a + (g.count ?? 1), 0), 0)
  }

  /**
   * A step nobody consumes: chained to the next step of its part only when the two share an NPC or an
   * item; otherwise it is a sibling under its part's next hand-in, else the root. ("Any order" lists
   * were drawn as strict chains: The Worldly Path's kill list 7 deep.) An action line (a step with
   * nothing to link, questStepRole.ts) takes its place in page order instead (`actionTargets`), and a
   * loose step right before one feeds it (owner 2026-12-03: The Torrid Corruptor's "Step" boxes all
   * hung on the final hand-in). A step the page words as another way ("OR ...", "Alternate ...") is never the
   * linked next: Necromancer Epic's optional Symbol of Testing hand-in hung under "OR Kill Kazen Fecae".
   */
  chainLoose(root: TNode): void {
    for (const s of this.steps) {
      const node = this.nodes.get(s.id)
      if (!node || node === root || this.parented.has(s.id)) continue
      this.parented.add(s.id)
      const { placed, loots } = this.pagePlace(s, node, root)
      // never chained to a step worded as another way ("OR Kill Kazen Fecae"): the two ways are siblings, not a run
      const linked = (t: QuestStep): boolean => questStepsLinked(s, t) && !questWordedOtherWay(t.text)
      const at = placed.length ? placed : [this.nextInPart(s, linked) ?? this.nextInPart(s, consumes) ?? root]
      // one kill for the whole run of loots: the loots after the first wait on it with a count of 0 (no "Kill ×2")
      for (const t of at) this.hangLoose(s, node, t, loots.indexOf(t) > 0)
      this.placedAt.set(node, at)
    }
  }

  /** A loose step under `t`: it only comes before, so it is asked once however often `t` is repeated. `again`: another loot
   *  of the one kill, no second kill. */
  hangLoose(s: QuestStep, node: TNode, t: TNode, again: boolean): void {
    // an optional line getting what the step takes is another way to it ("Kill a tiger ... for a high quality skin")
    const same = (e: TNode): boolean => e !== node && e.item !== undefined && e.item.toLowerCase() === node.item?.toLowerCase()
    const way = (s.optional === true || questWordedOtherWay(s.text)) && t.kids.some((e) => same(e.t))
    // a line that gets several of what no step names again ("Loot four Yakman Parts"): that many
    addEdge(t, node, again || way ? 0 : questGotCount(node))
    for (const e of t.kids) if (e.t === node) e.once = true
  }

  /** A loose step's page-order place (an action line's, the action line after it, the loots after a kill); a place
   *  that would close a loop is not taken (the old place stands: the data's own loops are drawn as before). */
  pagePlace(s: QuestStep, node: TNode, root: TNode): { placed: TNode[]; loots: TNode[] } {
    const after = node.kind === 'other' ? undefined : this.actionAfter(s)
    const loots = node.kind === 'other' || after ? [] : this.lootAfterKill(s)
    const places = node.kind === 'other' ? this.actionTargets(s, root) : after ? [after] : loots
    return { placed: places.filter((t) => !reaches(node, t)), loots }
  }

  /**
   * A step that says it spawns an NPC comes before every step of the quest acting on that NPC (owner
   * 2026-12-03, The Fiery Avenger: "it's not obvious that you need to turn something in to get him to fight
   * you"; questSpawn.ts). A step already waiting on it keeps its path; an edge closing a loop is refused (the
   * old place stands). Once its NPC's steps wait on it, the place `chainLoose` gave it is dropped where a
   * path through them already leads there (no longer a loose box on the final hand-in).
   */
  linkSpawns(): void {
    const drawn = this.steps.filter((s) => this.nodes.has(s.id) && this.nodes.get(s.id)?.kind !== 'gate')
    const fed = new Set<TNode>()
    for (const { spawner, target, npc } of questSpawnPairs(drawn)) {
      const from = this.nodes.get(spawner.id)
      const to = this.nodes.get(target.id)
      if (from && to && linkSpawn(from, to, npc)) fed.add(from)
    }
    for (const from of fed) for (const p of this.placedAt.get(from) ?? []) dropIfLed(p, from)
  }

  /**
   * "Give Lord Grimrot Dark Reaver and the clicked Burning Soul of the Pious", then "Kill Lord Grimrot" in the same
   * part: the kill waits on that hand-in (owner, 2026-12-05, on the Quests overlay: the kill read as doable before the
   * turn-in that needs him alive). The latest earlier hand-in to the kill's NPC in its part; an edge unless a path
   * already leads there or it would close a loop. A line offered as one choice ("OPTIONAL: Give ...", "OR Kill ...")
   * orders nothing. Measured 2026-12-05: 12 such pairs in the pack; only 2 kills gained the wait (Lord Grimrot in
   * The Torrid Corruptor, Doldigun Steinwielder in Coldain Ring Quests), the others already waited through page order.
   */
  linkGiveThenKill(): void {
    const choice = (s: QuestStep): boolean => isShortcutId(s.id) || /^\s*(?:optional\b|or\b)/i.test(s.text)
    const drawn = this.steps.filter((s) => this.real(s) && !choice(s))
    for (const k of drawn) {
      if (k.kind !== 'kill' || !k.npc) continue
      const gave = drawn.filter((g) => g.order < k.order && g.part === k.part && g.kind === 'give' && lower(g.npc ?? '') === lower(k.npc ?? ''))
      const from = gave.length ? this.nodes.get(gave[gave.length - 1].id) : undefined
      const to = this.nodes.get(k.id)
      // an order, not an input: a count of 0, so the hand-in's need (and its items') is not doubled
      if (from && to && from !== to && !reaches(to, from) && !reaches(from, to)) addEdge(to, from, 0, false)
    }
  }

  /** The next step in page order that draws a node, when it is of the same part (nothing of another part between). */
  adjacent(s: QuestStep): QuestStep | undefined {
    const t = this.steps.slice(this.steps.indexOf(s) + 1).find((x) => this.nodes.has(x.id))
    return t && t.part === s.part ? t : undefined
  }

  isAction(t: QuestStep): boolean {
    return this.nodes.get(t.id)?.kind === 'other'
  }

  /** "Give Dason 500pp", then "Invis and run up to the Windmill": the action line right after a loose step comes after it. */
  actionAfter(s: QuestStep): TNode | undefined {
    const t = this.adjacent(s)
    return t && this.isAction(t) ? this.nodes.get(t.id) : undefined
  }

  /** "Kill Lord Grimrot", then "Loot Pestilence Scythe" naming no NPC: the loot is that kill's. */
  /** A run of such lines each saying "Loot" ("Loot Pestilence Scythe", "Loot Burning Soul of the Pestilent") is all that
   *  kill's (owner, 2026-12-05: the second loot read as doable before the kill). Measured 2026-12-05: one such run in
   *  the pack, The Torrid Corruptor's. */
  lootAfterKill(s: QuestStep): TNode[] {
    if (s.kind !== 'kill' || (s.receives?.length ?? 0) > 0) return []
    const loot = (t: QuestStep | undefined): t is QuestStep => t?.kind === 'loot' && !t.npc && (t.receives?.length ?? 0) > 0
    const saysLoot = (t: QuestStep): boolean => /^\s*loot\b/i.test(t.text)
    const first = this.adjacent(s)
    if (!loot(first)) return []
    const run = [first]
    if (saysLoot(first)) for (let t = this.adjacent(first); loot(t) && saysLoot(t); t = this.adjacent(t)) run.push(t)
    return run.flatMap((t) => this.nodes.get(t.id) ?? [])
  }

  /** A real step of the part: drawn, not a faction gate (gates are shared across quests), not another action line, not a
   *  sub-quest's node (the walk draws a collapsed sub-quest without kids: a step placed under it would vanish). */
  real(t: QuestStep): boolean {
    const n = this.nodes.get(t.id)
    return !!n && n.kind !== 'gate' && n.kind !== 'other' && n.kind !== 'quest'
  }

  /**
   * An action line's place in page order: before the next real step of its part (one it shares an NPC
   * or item with first); a run of them are siblings there, never a chain (a list of names is any
   * order). After the part's last real step: beside that step, under what it feeds.
   */
  actionTargets(s: QuestStep, root: TNode): TNode[] {
    const next = this.nextInPart(s, (t) => questStepsLinked(s, t)) ?? this.nextInPart(s, (t) => this.real(t))
    if (next) return [next]
    const before = this.steps.filter((t) => t.order < s.order && t.part === s.part && this.real(t))
    const prev = before.length ? this.nodes.get(before[before.length - 1].id) : undefined
    const own = this.nodes.get(s.id)
    const feeds = prev ? this.parentsOf(prev, root).filter((p) => p !== own) : []
    return feeds.length ? feeds : [root]
  }

  /** The tree's nodes (and the root) that have `t` as a kid. */
  parentsOf(t: TNode, root: TNode): TNode[] {
    return [...new Set([root, ...this.nodes.values()])].filter((p) => p.kids.some((e) => e.t === t))
  }
}

/** `to` waits on `from`, which spawns its NPC: an edge unless a path already leads there; false when that would close a loop.
 *  The edge is an order, not an input (count 0, as linkGiveThenKill's): Qeynos Badge Quests' Guard Helminth, who hands
 *  the Seal back and turns into the NPC the next kill needs, read x2 down the whole badge chain. */
function linkSpawn(from: TNode, to: TNode, npc: string): boolean {
  if (from === to || reaches(from, to)) return false
  if (!reaches(to, from)) addEdge(to, from, 0, false)
  to.spawnedBy = [...new Set([...(to.spawnedBy ?? []), from])]
  if (!(from.spawns ?? []).includes(npc)) from.spawns = [...(from.spawns ?? []), npc]
  return true
}

/** `p`'s direct edge to `t` goes when `p` reaches `t` without it (a spawn step's old loose place). */
function dropIfLed(p: TNode, t: TNode): void {
  const at = p.kids.findIndex((e) => e.t === t)
  if (at < 0) return
  const [edge] = p.kids.splice(at, 1)
  if (!reaches(p, t)) p.kids.splice(at, 0, edge)
}

/** One quest's step tree, the quests to do first standing where what they give is used (questPrereqPlace.ts). */
export function questTemplate(q: QuestEntry, detail: QuestDetail | undefined, ctx: TemplateCtx): TNode {
  const root = stepTemplate(q, detail, ctx)
  placePrereqs(root, q, detail, ctx)
  // a step yielding several items: one node per item, or one for all with the switch on (owner 2026-12-06)
  splitYields(root, ctx.combine === true)
  return root
}

/** The tree from the quest's steps when it has any, else the sparse hand-in to the giver. */
function stepTemplate(q: QuestEntry, detail: QuestDetail | undefined, ctx: TemplateCtx): TNode {
  const prose = foldProse([...(detail?.steps ?? [])].sort((a, b) => a.order - b.order))
  const folded = foldAdvice(prose.steps, prose.notes)
  if (!folded.steps.length) return sparseTemplate(q, detail, ctx)
  // the two combines that swap the reward back and forth are a note, not steps (questSwap.ts, owner 2026-12-10)
  const swapped = questSwapSteps(questWithShortcuts(questGetsItself(folded.steps)))
  // a hand-in's follow-up talk is a step of its own right after it (questSayChain.ts, owner 2026-12-08)
  const sayLines = detail?.sayLines ?? []
  const withAfters = questStepsWithAfterGives(swapped.steps, sayLines)
  const tree = new StepTree(q.page, withAfters.steps, ctx, folded.notes)
  tree.sayLines = sayLines
  tree.options = detail?.options === true
  tree.afters = withAfters.after
  tree.makeNodes()
  questMarkSwap(tree.nodes, swapped.swap)
  for (const s of withAfters.steps) tree.wireKids(s)
  const { pieces, rootStep, late } = tree.pickRoots(new Set((q.rewards ?? []).map((r) => lower(r.name))))
  const multi = pieces.length > 1
  const first = (rootStep && tree.nodes.get(rootStep.id)) ?? syntheticRoot(q)
  tree.forwardNeeds(first)
  questLinkOneOf(withAfters.steps, tree.nodes, tree.parented)
  tree.chainLoose(first)
  tree.orderSubQuests(first)
  tree.linkSpawns()
  tree.linkGiveThenKill()
  questLendMarks(tree) // a needs-only line's note and danger on its item's node
  questPlaceAfters(tree.afters, tree.nodes, first, { parentsOf: (t) => tree.parentsOf(t, first), stepOf: (t) => withAfters.steps.find((s) => s.id === t.stepId) })
  questAddObserved(tree.nodes.values(), detail) // the owner's log notes on their steps
  return questTreeEnd(first, multi ? pieces.slice(0, -1).flatMap((p) => tree.nodes.get(p.id) ?? []) : undefined, { q, detail, ctx, late, endStep: rootStep })
}

