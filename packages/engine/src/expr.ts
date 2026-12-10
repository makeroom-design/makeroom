// Small, safe formula language for recipe parts: "width - 2in", "max(seats, 2) * 2ft", "i * 1ft 6in".
// Numbers with a unit become millimeters. Bare numbers stay plain numbers.

import { MM } from './units.ts'

export class ExprError extends Error {}

type Tok = { t: 'num'; v: number; unit: boolean } | { t: 'id'; v: string } | { t: 'op'; v: string }

const UNIT: Record<string, number> = {
  in: MM.in,
  ft: MM.ft,
  mm: 1,
  cm: 10,
  m: 1000,
  "'": MM.ft,
  '"': MM.in,
}

function lex(src: string): Tok[] {
  const toks: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    const num = /^(\d*\.?\d+)\s*(in|ft|mm|cm|m(?![a-z])|'|")?/.exec(src.slice(i))
    if (num && /[\d.]/.test(c)) {
      const unit = num[2]
      const v = Number(num[1]) * (unit ? UNIT[unit] : 1)
      const prev = toks[toks.length - 1]
      // "1ft 6in" is one length.
      if (unit && prev?.t === 'num' && prev.unit) prev.v += v
      else toks.push({ t: 'num', v, unit: !!unit })
      i += num[0].length
      continue
    }
    const id = /^[a-zA-Z_][\w-]*/.exec(src.slice(i))
    if (id) {
      toks.push({ t: 'id', v: id[0] })
      i += id[0].length
      continue
    }
    const two = src.slice(i, i + 2)
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) {
      toks.push({ t: 'op', v: two })
      i += 2
      continue
    }
    if ('+-*/%(),<>?:!'.includes(c)) {
      toks.push({ t: 'op', v: c })
      i++
      continue
    }
    throw new ExprError(`Unexpected "${c}" in "${src}"`)
  }
  return toks
}

const FUNCS: Record<string, (...a: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  sqrt: Math.sqrt,
  clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
}

export type Vars = Record<string, number>

/** Evaluate a formula. `vars` hold settings (lengths already in mm). */
export function evaluate(src: string, vars: Vars): number {
  const toks = lex(src)
  let p = 0
  const peek = () => toks[p]
  const eat = (v?: string) => {
    const t = toks[p++]
    if (!t || (v !== undefined && t.v !== v)) throw new ExprError(`Expected "${v ?? 'a value'}" in "${src}"`)
    return t
  }
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v

  const primary = (): number => {
    const t = peek()
    if (!t) throw new ExprError(`"${src}" ends too early`)
    if (t.t === 'num') {
      p++
      return t.v
    }
    if (t.t === 'id') {
      p++
      if (isOp('(')) {
        eat('(')
        const args: number[] = []
        if (!isOp(')')) {
          args.push(ternary())
          while (isOp(',')) {
            eat(',')
            args.push(ternary())
          }
        }
        eat(')')
        const fn = FUNCS[t.v]
        if (!fn) throw new ExprError(`Unknown function "${t.v}"`)
        return fn(...args)
      }
      if (t.v === 'true') return 1
      if (t.v === 'false') return 0
      if (!(t.v in vars)) throw new ExprError(`Unknown name "${t.v}" in "${src}"`)
      return vars[t.v]
    }
    if (isOp('(')) {
      eat('(')
      const v = ternary()
      eat(')')
      return v
    }
    if (isOp('-')) {
      eat('-')
      return -primary()
    }
    if (isOp('!')) {
      eat('!')
      return primary() ? 0 : 1
    }
    throw new ExprError(`Unexpected "${t.v}" in "${src}"`)
  }
  const mul = (): number => {
    let v = primary()
    while (isOp('*') || isOp('/') || isOp('%')) {
      const op = eat().v
      const r = primary()
      v = op === '*' ? v * r : op === '/' ? v / r : v % r
    }
    return v
  }
  const add = (): number => {
    let v = mul()
    while (isOp('+') || isOp('-')) {
      const op = eat().v
      const r = mul()
      v = op === '+' ? v + r : v - r
    }
    return v
  }
  const cmp = (): number => {
    let v = add()
    while (['<', '>', '<=', '>=', '==', '!='].some(isOp)) {
      const op = eat().v
      const r = add()
      v = Number(
        op === '<'
          ? v < r
          : op === '>'
            ? v > r
            : op === '<='
              ? v <= r
              : op === '>='
                ? v >= r
                : op === '=='
                  ? v === r
                  : v !== r,
      )
    }
    return v
  }
  const logic = (): number => {
    let v = cmp()
    while (isOp('&&') || isOp('||')) {
      const op = eat().v
      const r = cmp()
      v = op === '&&' ? Number(!!v && !!r) : Number(!!v || !!r)
    }
    return v
  }
  const ternary = (): number => {
    const c = logic()
    if (isOp('?')) {
      eat('?')
      const a = ternary()
      eat(':')
      const b = ternary()
      return c ? a : b
    }
    return c
  }
  const v = ternary()
  if (p < toks.length) throw new ExprError(`Unexpected "${toks[p].v}" in "${src}"`)
  if (!Number.isFinite(v)) throw new ExprError(`"${src}" doesn't give a number`)
  return v
}

/** True when the formula is a single bare number like "3" (so a length context can apply design units). */
export function isBareNumber(src: string): boolean {
  return /^\s*-?\d*\.?\d+\s*$/.test(src)
}
