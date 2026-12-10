import { describe, expect, test } from 'vitest'
import { formatArea, formatLength, lengthAttr, MM, parseLength } from '../src/index.ts'

describe('parseLength', () => {
  test.each([
    ['12ft', 12 * MM.ft],
    ['12 ft', 12 * MM.ft],
    ["12'", 12 * MM.ft],
    ['6ft 9in', 6 * MM.ft + 9 * MM.in],
    ['6 ft 9 in', 6 * MM.ft + 9 * MM.in],
    [`6' 9"`, 6 * MM.ft + 9 * MM.in],
    ['4.5in', 4.5 * MM.in],
    ['4½ in', 4.5 * MM.in],
    ['3 1/2 in', 3.5 * MM.in],
    ['1.8m', 1800],
    ['350cm', 3500],
    ['20mm', 20],
    ['-2ft', -2 * MM.ft],
  ])('%s', (input, mm) => expect(parseLength(input)).toBeCloseTo(mm, 6))

  test('bare numbers use the design units', () => {
    expect(parseLength('3', 'ft')).toBeCloseTo(3 * MM.ft)
    expect(parseLength('3', 'm')).toBe(3000)
    expect(parseLength(0)).toBe(0)
  })

  test('rejects nonsense with a helpful message', () => {
    expect(() => parseLength('wide')).toThrow(/12ft/)
    expect(() => parseLength('3 bananas')).toThrow()
  })
})

describe('formatting', () => {
  test('feet and inches', () => {
    expect(formatLength(6 * MM.ft + 9 * MM.in)).toBe('6 ft 9 in')
    expect(formatLength(12 * MM.ft)).toBe('12 ft')
    expect(formatLength(9.5 * MM.in)).toBe('9½ in')
    expect(formatLength(2 * MM.ft + 10 * MM.in)).toBe('2 ft 10 in')
  })
  test('metric', () => {
    expect(formatLength(1800, 'm')).toBe('1.8 m')
    expect(formatLength(450, 'm')).toBe('45 cm')
  })
  test('attribute form round-trips', () => {
    for (const s of ['6ft 9in', '12ft', '4.5in', '1.8m', '45cm']) {
      const units = s.endsWith('m') ? 'm' : 'ft'
      expect(parseLength(lengthAttr(parseLength(s), units))).toBeCloseTo(parseLength(s), 3)
    }
  })
  test('area', () => {
    expect(formatArea(20 * MM.ft * 16 * MM.ft)).toBe('320 sq ft')
  })
})
