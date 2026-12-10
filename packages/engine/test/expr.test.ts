import { expect, test } from 'vitest'
import { evaluate, MM } from '../src/index.ts'

test('formulas with units and settings', () => {
  expect(evaluate('width - 2in', { width: 1000 })).toBeCloseTo(1000 - 2 * MM.in)
  expect(evaluate('max(seats, 2) * 2ft', { seats: 3 })).toBeCloseTo(6 * MM.ft)
  expect(evaluate('(a + b) / 2', { a: 2, b: 4 })).toBe(3)
  expect(evaluate('i % 2 == 0 ? 1 : 0', { i: 4 })).toBe(1)
  expect(evaluate('-3 + 1ft 6in', {})).toBeCloseTo(-3 + 18 * MM.in)
  expect(() => evaluate('width +', { width: 1 })).toThrow()
  expect(() => evaluate('alert(1)', {})).toThrow(/Unknown function/)
  expect(() => evaluate('nope', {})).toThrow(/Unknown name/)
})
