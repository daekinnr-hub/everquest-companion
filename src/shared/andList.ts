// andList.ts - names as a sentence lists them: "A", "A and B", "A, B and C".

export const andList = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`)
