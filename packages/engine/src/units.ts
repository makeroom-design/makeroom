// Lengths are stored as millimeters everywhere inside the engine.
// People and agents type them the way they say them: "12ft", "6 ft 9 in", "6' 9\"", "1.8m", "350cm".

export type Units = 'ft' | 'm'

export const MM = {
  in: 25.4,
  ft: 304.8,
  mm: 1,
  cm: 10,
  m: 1000,
} as const

const UNIT_ALIASES: Record<string, keyof typeof MM> = {
  in: 'in',
  inch: 'in',
  inches: 'in',
  '"': 'in',
  '″': 'in',
  ft: 'ft',
  foot: 'ft',
  feet: 'ft',
  "'": 'ft',
  '′': 'ft',
  mm: 'mm',
  cm: 'cm',
  m: 'm',
  meter: 'm',
  meters: 'm',
  metre: 'm',
  metres: 'm',
}

const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 }

export class UnitError extends Error {}

/** Parse a length into millimeters. A bare number uses the design's units (feet or meters). */
export function parseLength(input: string | number, units: Units = 'ft'): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new UnitError(`Not a length: ${input}`)
    return input * (units === 'ft' ? MM.ft : MM.m)
  }
  let text = input.trim().toLowerCase()
  if (!text) throw new UnitError('Empty length')
  for (const [glyph, value] of Object.entries(FRACTIONS))
    text = text.replaceAll(glyph, `.${String(value).slice(2)}`)
  let sign = 1
  if (text.startsWith('-')) {
    sign = -1
    text = text.slice(1).trim()
  }
  if (/^\d*\.?\d+(e-?\d+)?$/.test(text)) return sign * parseLength(Number(text), units)

  const re =
    /(\d*\.?\d+)(?:\s*(\d+)\/(\d+))?\s*(inches|inch|in|feet|foot|ft|mm|cm|meters|meter|metres|metre|m|'|"|′|″)/gy
  let total = 0
  let matched = false
  let pos = 0
  while (pos < text.length) {
    while (text[pos] === ' ' || text[pos] === ',') pos++
    if (pos >= text.length) break
    re.lastIndex = pos
    const m = re.exec(text)
    if (!m) throw new UnitError(`Can't read "${input}" as a length. Try 12ft, 6ft 9in or 1.8m.`)
    let value = Number(m[1])
    if (m[2] && m[3]) value += Number(m[2]) / Number(m[3])
    total += value * MM[UNIT_ALIASES[m[4]]]
    matched = true
    pos = re.lastIndex
  }
  if (!matched) throw new UnitError(`Can't read "${input}" as a length.`)
  return sign * total
}

export function tryParseLength(input: string | number | undefined, units: Units): number | undefined {
  if (input === undefined || input === '') return undefined
  try {
    return parseLength(input, units)
  } catch {
    return undefined
  }
}

function trimNumber(n: number, digits: number): string {
  return Number(n.toFixed(digits)).toString()
}

/** Format millimeters for people: "6 ft 9 in", "9½ in", "1.8 m". */
export function formatLength(mm: number, units: Units = 'ft', compact = false): string {
  const sp = compact ? '' : ' '
  if (units === 'm') {
    if (Math.abs(mm) < 1000) return `${trimNumber(mm / 10, 1)}${sp}cm`
    return `${trimNumber(mm / 1000, 2)}${sp}m`
  }
  const sign = mm < 0 ? '-' : ''
  const quarters = Math.round((Math.abs(mm) / MM.in) * 4)
  const feet = Math.floor(quarters / 48)
  const restQ = quarters - feet * 48
  const inches = Math.floor(restQ / 4)
  const frac = ['', '¼', '½', '¾'][restQ % 4]
  const inText = inches === 0 && frac ? frac : `${inches}${frac}`
  if (quarters === 0) return '0'
  if (feet === 0) return `${sign}${inText}${sp}in`
  if (restQ === 0) return `${sign}${feet}${sp}ft`
  return `${sign}${feet}${sp}ft ${inText}${sp}in`
}

/** Compact form written back into .makeroom files: "6ft 9in", "1.8m". */
export function lengthAttr(mm: number, units: Units = 'ft'): string {
  if (units === 'm') {
    if (Math.abs(mm) < 1000) return `${trimNumber(mm / 10, 1)}cm`
    return `${trimNumber(mm / 1000, 3)}m`
  }
  const quarters = Math.round((Math.abs(mm) / MM.in) * 4)
  if (quarters === 0) return '0'
  const sign = mm < 0 ? '-' : ''
  const feet = Math.floor(quarters / 48)
  const inches = (quarters - feet * 48) / 4
  if (feet === 0) return `${sign}${inches}in`
  if (inches === 0) return `${sign}${feet}ft`
  return `${sign}${feet}ft ${inches}in`
}

export function formatArea(mm2: number, units: Units = 'ft'): string {
  if (units === 'm') return `${trimNumber(mm2 / 1e6, 1)} sq m`
  return `${Math.round(mm2 / (MM.ft * MM.ft)).toLocaleString('en-US')} sq ft`
}
