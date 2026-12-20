// shared/worldMap/data.ts — the World map's hand-made tables (plan docs/community/plans/2026-12-03-quest-map.md).
//
// EVERY NUMBER HERE IS IN POSTER SPACE: the pixel grid of the classic "World of Norrath" poster
// (EverQuest / The Ruins of Kunark, 2000), 1476 x 1188, its layout and continent arrangement, which is
// NOT to scale. Nothing of the poster's art is in the app: the spots are where it prints each zone's
// label, and the coastlines are drawn by hand to follow its shapes. The screen says "approximate".
//
// How a zone gets its spot (`placementOf`, layout.ts): a label the poster prints (POSTER), a hand spot
// inside an area the poster names (AREA: the four Karanas inside "Plains of Karana", the Freeports...),
// offshore beside its way in (OFFSHORE: the planes), else BESIDE the zone(s) you walk in from (read
// off the map packs' zone lines once, 2026-12-03, walks first, then docks and portals).

export type Pt = readonly [number, number]

/** The sheet the layout fits to the screen: x, y, width, height in poster units (Kunark's south only once Kunark is in). */
export const SHEET = { x: 40, y: 80, w: 1370, h: 1040 } as const
export const SHEET_NO_KUNARK = { x: 40, y: 80, w: 1370, h: 680 } as const

/** A zone label the poster prints. */
export const POSTER: Readonly<Record<string, Pt>> = {
  halas: [550, 172], everfrost: [500, 212], misty: [606, 272], rivervale: [572, 332], kithicor: [705, 348], lavastorm: [790, 218],
  neriaka: [822, 288], nektulos: [770, 322], qeynos: [416, 352], erudsxing: [393, 462], oot: [856, 462], oasis: [712, 525],
  rathemtn: [505, 492], lakerathe: [522, 522], feerrott: [495, 548], oggok: [612, 552], innothule: [786, 612], grobb: [784, 690],
  erudnext: [296, 428], tox: [215, 505], kerraridge: [128, 525], paineel: [185, 568], hole: [182, 600],
  butcher: [960, 335], kaladima: [920, 398], gfaydark: [1185, 310], felwithea: [1320, 308], lfaydark: [1015, 378], steamfont: [1300, 452],
  akanon: [1290, 505], cauldron: [945, 452], timorous: [1120, 542],
  overthere: [930, 748], warslikswood: [1040, 738], fieldofbone: [1160, 778], frontiermtns: [900, 822], burningwood: [826, 866],
  lakeofillomen: [1025, 866], swampofnohope: [1162, 892], trakanon: [1212, 905], dreadlands: [995, 932], emeraldjungle: [1205, 1000]
}

/** Placed by hand inside an area the poster names. */
export const AREA: Readonly<Record<string, Pt>> = {
  qeynos2: [426, 322], qeytoqrg: [458, 334], qrg: [462, 294], qey2hh1: [478, 382], northkarana: [540, 360], southkarana: [535, 450],
  eastkarana: [600, 385], highpass: [652, 360], commons: [695, 402], ecommons: [752, 395], freportw: [795, 420], freportn: [808, 392],
  freporte: [838, 428], nro: [752, 455], sro: [710, 595], cabwest: [1122, 848], cabeast: [1158, 836]
}

/** The planes are on no continent: offshore beside the zone you reach them from. */
export const OFFSHORE: Readonly<Record<string, Pt>> = { airplane: [872, 330], fearplane: [430, 700], hateplane: [866, 560] }

/** Beside the zone(s) you walk in from, for every Classic and Kunark zone the poster does not name. */
export const BESIDE: Readonly<Record<string, readonly string[]>> = {
  befallen: ['commons'], blackburrow: ['everfrost', 'qeytoqrg'], erudnint: ['erudnext'], soldungb: ['lavastorm'], najena: ['lavastorm'],
  neriakb: ['neriaka'], kaladimb: ['kaladima'], permafrost: ['everfrost'], guktop: ['innothule'], paw: ['southkarana'], gukbottom: ['innothule'],
  soltemple: ['lavastorm'], arena: ['lakerathe'], cazicthule: ['feerrott'], crushbone: ['gfaydark'], felwitheb: ['felwithea'],
  highkeep: ['highpass'], kedge: ['cauldron'], beholder: ['eastkarana'], mistmoore: ['lfaydark'], qcat: ['qeynos', 'qeynos2'],
  runnyeye: ['misty'], soldunga: ['lavastorm'], unrest: ['cauldron'], chardok: ['burningwood'], charasis: ['overthere'],
  citymist: ['emeraldjungle'], dalnir: ['warslikswood'], droga: ['frontiermtns'], kaesora: ['fieldofbone'], karnor: ['dreadlands'],
  kurn: ['fieldofbone'], nurga: ['frontiermtns'], sebilis: ['trakanon'], skyfire: ['burningwood', 'overthere'], neriakc: ['neriakb'],
  neriakd: ['neriakc'], veeshan: ['skyfire'],
  // From the zone-line labels of the brewall maps (`to_Veksar` / `to_Lake_of_Ill_Omen`, `to_Chardok:_The_Halls_of_Betrayal` / `to_Chardok`).
  veksar: ['lakeofillomen'], chardokb: ['chardok'],
  // The default set's own labels: `to_Tomar's_Terrorfields` in Lake of Ill Omen, Swamp of No Hope and the Dreadlands.
  firiona: ['lakeofillomen', 'swampofnohope']
}

/** A continent outline, drawn by hand to follow the poster's shape; `kunark` land shows once Kunark is in. */
export interface Land {
  name: string
  kunark?: true
  pts: readonly Pt[]
}

export const LAND: readonly Land[] = [
  {
    name: 'antonica',
    // the north-east coast sits out past Lavastorm (the PoC's line cut through it, owner review 2026-12-03)
    pts: [[400, 190], [450, 168], [520, 150], [600, 150], [690, 165], [760, 158], [812, 170], [856, 196], [862, 238], [852, 272], [836, 320], [846, 360], [830, 400], [852, 432], [830, 470], [800, 500], [800, 540], [822, 580], [832, 622], [815, 662], [802, 706], [770, 712], [745, 690], [720, 662], [690, 668], [660, 652], [640, 662], [600, 666], [560, 660], [520, 652], [470, 656], [436, 640], [424, 600], [440, 560], [470, 530], [458, 512], [444, 498], [440, 470], [452, 440], [422, 415], [402, 380], [410, 340], [396, 300], [405, 260], [394, 225]]
  },
  {
    name: 'odus',
    pts: [[165, 420], [210, 400], [260, 404], [302, 410], [332, 420], [346, 452], [346, 500], [340, 560], [330, 610], [310, 655], [286, 662], [288, 612], [300, 562], [302, 516], [287, 490], [270, 476], [265, 520], [255, 570], [240, 610], [225, 646], [190, 656], [160, 642], [148, 600], [155, 555], [150, 500], [160, 456]]
  },
  {
    name: 'faydwer',
    pts: [[900, 320], [940, 305], [1000, 300], [1060, 310], [1110, 300], [1160, 270], [1230, 264], [1300, 274], [1350, 300], [1366, 340], [1340, 390], [1322, 410], [1350, 460], [1370, 510], [1386, 560], [1366, 592], [1335, 582], [1310, 552], [1280, 527], [1250, 502], [1220, 482], [1180, 472], [1140, 482], [1100, 482], [1060, 472], [1020, 482], [990, 502], [960, 522], [920, 522], [904, 496], [920, 470], [904, 440], [894, 400], [905, 360]]
  },
  {
    name: 'kunark',
    kunark: true,
    pts: [[788, 800], [830, 760], [890, 730], [950, 714], [1010, 704], [1080, 706], [1150, 700], [1200, 714], [1252, 736], [1286, 780], [1292, 840], [1282, 900], [1270, 960], [1250, 1012], [1220, 1042], [1170, 1046], [1120, 1032], [1080, 1012], [1040, 992], [990, 976], [940, 970], [890, 960], [845, 936], [810, 900], [784, 860]]
  }
]

/** Isles: centre x, y, radius x, y; Kunark's flagged. */
export interface Isle {
  c: Pt
  r: Pt
  kunark?: true
}

export const ISLES: readonly Isle[] = [
  { c: [130, 525], r: [26, 18] }, { c: [1100, 1064], r: [36, 18], kunark: true }, { c: [1180, 630], r: [28, 16] }, { c: [1232, 642], r: [18, 12] },
  { c: [1140, 664], r: [12, 9] }, { c: [1272, 618], r: [9, 7] }, { c: [1258, 548], r: [14, 10] }, { c: [445, 684], r: [16, 9] },
  { c: [272, 692], r: [9, 14] }, { c: [282, 738], r: [7, 10] }
]

/** A lake: centre, radii, its name, the zone that IS the lake (its bubble then names it). */
export interface Lake {
  c: Pt
  r: Pt
  name: string
  zone?: string
  kunark?: true
}

export const LAKES: readonly Lake[] = [
  { c: [1020, 862], r: [92, 46], name: 'Lake of Ill Omen', zone: 'lakeofillomen', kunark: true },
  { c: [1120, 450], r: [38, 21], name: 'Wayunder Lake' },
  { c: [1266, 402], r: [25, 21], name: 'Elizerain Lake' },
  { c: [696, 284], r: [22, 13], name: 'Lake Neriuss' },
  { c: [522, 522], r: [18, 10], name: 'Lake Rathetear', zone: 'lakerathe' },
  { c: [1256, 772], r: [14, 20], name: 'Lake of Dismay', kunark: true }
]

/** A sea's name on the water; a sea that is a zone is named by its bubble instead. */
export interface SeaLabel {
  at: Pt
  name: string
  zone?: string
}

export const SEAS: readonly SeaLabel[] = [
  { at: [75, 470], name: 'Abysmal Sea' }, { at: [690, 722], name: 'Gulf of Gunthak' }, { at: [525, 690], name: 'The Buried Sea' },
  { at: [245, 690], name: 'Gulf of Uzun' }, { at: [312, 470], name: 'The Vasty Deep' }, { at: [393, 488], name: "Erud's Crossing", zone: 'erudsxing' },
  { at: [862, 492], name: 'Ocean of Tears', zone: 'oot' }, { at: [1120, 574], name: 'The Timorous Deep', zone: 'timorous' }
]

export const CONTINENT_LABELS: readonly { at: Pt; name: string; kunark?: true }[] = [
  { at: [615, 104], name: 'Antonica' }, { at: [262, 376], name: 'Odus' }, { at: [1040, 278], name: 'Faydwer' }, { at: [945, 696], name: 'Kunark', kunark: true }
]

export type Terrain = 'plains' | 'forest' | 'jungle' | 'desert' | 'snow' | 'mountains' | 'swamp' | 'volcanic' | 'waste'

export const TERRAINS: readonly Terrain[] = ['plains', 'forest', 'jungle', 'desert', 'snow', 'mountains', 'swamp', 'volcanic', 'waste']

/** Soft terrain patches for the Dark and Parchment styles: kind, centre, radii (poster space). */
export const PATCHES: readonly (readonly [Terrain, number, number, number, number])[] = [
  ['snow', 515, 205, 120, 55], ['snow', 455, 250, 45, 35], ['snow', 640, 180, 60, 25], ['volcanic', 790, 220, 58, 28],
  ['forest', 475, 322, 38, 28], ['forest', 512, 282, 28, 22], ['forest', 705, 348, 42, 28], ['forest', 772, 322, 40, 32], ['forest', 1190, 320, 85, 45],
  ['forest', 1015, 382, 62, 26], ['forest', 215, 505, 42, 38], ['forest', 1042, 740, 42, 24], ['forest', 826, 866, 24, 40],
  ['jungle', 1205, 1000, 62, 34], ['jungle', 1245, 830, 28, 45],
  ['mountains', 622, 425, 22, 75], ['mountains', 508, 494, 55, 16], ['mountains', 955, 330, 48, 22], ['mountains', 1080, 410, 42, 14],
  ['mountains', 1302, 462, 36, 72], ['mountains', 900, 822, 55, 26], ['mountains', 1214, 905, 18, 58], ['mountains', 218, 420, 48, 22], ['mountains', 250, 545, 18, 58],
  ['desert', 742, 505, 70, 95], ['desert', 312, 585, 22, 70],
  ['waste', 662, 582, 48, 28], ['waste', 537, 600, 40, 30], ['waste', 182, 602, 40, 28], ['waste', 1356, 560, 30, 30],
  ['swamp', 495, 550, 48, 28], ['swamp', 786, 622, 40, 42], ['swamp', 1162, 892, 44, 34], ['swamp', 592, 622, 40, 16],
  ['plains', 520, 395, 95, 62], ['plains', 1035, 442, 45, 20], ['plains', 745, 400, 55, 25]
]

/** Terrain by zone where the name does not say it (the cities take their surroundings'). */
export const TERRAIN_HAND: Readonly<Record<string, Terrain>> = {
  halas: 'snow', everfrost: 'snow', lavastorm: 'volcanic', skyfire: 'volcanic', burningwood: 'volcanic', dreadlands: 'waste', overthere: 'waste',
  fieldofbone: 'waste', paineel: 'waste', butcher: 'mountains', steamfont: 'mountains', highpass: 'mountains', beholder: 'mountains', akanon: 'mountains',
  kaladima: 'mountains', kaladimb: 'mountains', frontiermtns: 'mountains', rathemtn: 'mountains', feerrott: 'swamp', grobb: 'swamp', oggok: 'swamp',
  cabeast: 'swamp', cabwest: 'swamp', lakeofillomen: 'jungle', trakanon: 'jungle', kerraridge: 'jungle', emeraldjungle: 'jungle', cauldron: 'forest',
  felwithea: 'forest', felwitheb: 'forest', neriaka: 'forest', neriakb: 'forest', neriakc: 'forest', neriakd: 'forest', misty: 'forest',
  rivervale: 'plains', nro: 'desert', sro: 'desert', oasis: 'desert'
}

/** Terrain read from a zone's name, first match wins. */
export const TERRAIN_BY_NAME: readonly (readonly [RegExp, Terrain])[] = [
  [/frost|ice|snow/i, 'snow'], [/desert|oasis/i, 'desert'], [/jungle/i, 'jungle'], [/forest|faydark|wood|thicket|glade/i, 'forest'],
  [/swamp|marsh|mire/i, 'swamp'], [/mountain|peak|teeth|ridge/i, 'mountains']
]

/** Zones that are water: drawn as water, no terrain of their own. */
export const WATER: ReadonlySet<string> = new Set(['oot', 'erudsxing', 'timorous', 'lakerathe'])

export const DUNGEONS: ReadonlySet<string> = new Set([
  'befallen', 'blackburrow', 'guktop', 'gukbottom', 'soldunga', 'soldungb', 'soltemple', 'najena', 'unrest', 'mistmoore', 'crushbone', 'runnyeye',
  'cazicthule', 'qcat', 'hole', 'kedge', 'paw', 'highkeep', 'kaesora', 'sebilis', 'chardok', 'karnor', 'citymist', 'droga', 'nurga', 'dalnir',
  'charasis', 'kurn', 'veeshan', 'permafrost', 'veksar', 'chardokb'
])

export const PLANES: ReadonlySet<string> = new Set(['airplane', 'fearplane', 'hateplane'])

/** Regions: walk-connected areas grown out from seed zones, coloured from the Quests tab's zone palette. */
export const REGIONS: readonly { name: string; color: string; seeds: readonly string[] }[] = [
  { name: 'Odus', color: '#5fc4b8', seeds: ['erudnext', 'paineel', 'tox', 'kerraridge', 'hole', 'erudnint'] },
  { name: 'Qeynos and the north', color: '#96aac8', seeds: ['qeynos', 'qeynos2', 'halas', 'everfrost', 'qrg', 'blackburrow', 'permafrost', 'erudsxing'] },
  { name: 'The Karanas', color: '#6fb3d2', seeds: ['northkarana', 'southkarana', 'qey2hh1', 'eastkarana', 'paw', 'lakerathe', 'highpass'] },
  { name: 'Commonlands and Freeport', color: '#e0a94a', seeds: ['commons', 'ecommons', 'freporte', 'freportw', 'freportn', 'kithicor', 'nektulos', 'oot'] },
  { name: 'Ro, Feerrott and Neriak', color: '#e07a6a', seeds: ['nro', 'sro', 'oasis', 'innothule', 'feerrott', 'rathemtn', 'lavastorm', 'neriaka'] },
  { name: 'Faydwer', color: '#5fbf72', seeds: ['butcher', 'gfaydark', 'lfaydark', 'steamfont', 'mistmoore', 'kaladima'] },
  { name: 'Kunark', color: '#d4a373', seeds: ['timorous', 'overthere', 'fieldofbone', 'emeraldjungle', 'dreadlands', 'citymist'] },
  { name: 'The planes', color: '#b39ddb', seeds: ['airplane', 'fearplane', 'hateplane'] }
]

// Timorous Deep's dock rules and the dropped seams live in shared/seamFixes.ts since 2026-12-08: the
// route search (zoneTravel) and this map read the one table.
