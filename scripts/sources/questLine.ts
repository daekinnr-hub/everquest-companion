/**
 * The quest scripts' line reader: src/shared/wikiLine.ts, where the item page parser reads it too
 * (its `|soldby` rows, main/itemSoldByParse.ts). Re-exported here by name (an `export *` across the
 * two trees left the named exports unresolved for the node test runner) so the quest readers keep
 * one import.
 */
export { MARK, countAround, display, linksIn, locIn, normalizeLine, numberOf, tokenize, withoutMarks } from '../../src/shared/wikiLine'
export type { LineLink, LineTokens } from '../../src/shared/wikiLine'
