import { describe, expect, it } from 'vitest'
import { continueSequence, parseMarker, plainBullet, romanValue } from './markers'

describe('parseMarker', () => {
  it.each([
    ['•', { kind: 'bullet', text: '•' }],
    ['', { kind: 'bullet', text: '' }],
    ['-', { kind: 'bullet', text: '-' }],
    ['1.', { kind: 'decimal', text: '1.', value: 1, pattern: '%1.' }],
    ['12)', { kind: 'decimal', text: '12)', value: 12, pattern: '%1)' }],
    ['(3)', { kind: 'decimal', text: '(3)', value: 3, pattern: '(%1)' }],
    ['a)', { kind: 'lowerLetter', text: 'a)', value: 1, pattern: '%1)' }],
    ['B.', { kind: 'upperLetter', text: 'B.', value: 2, pattern: '%1.' }],
    ['iv.', { kind: 'lowerRoman', text: 'iv.', value: 4, pattern: '%1.' }],
    ['XII)', { kind: 'upperRoman', text: 'XII)', value: 12, pattern: '%1)' }],
    ['1.1', { kind: 'outline', text: '1.1' }],
    ['2.3.1.', { kind: 'outline', text: '2.3.1.' }],
  ])('%s', (word, expected) => {
    expect(parseMarker(word)).toEqual(expected)
  })

  it.each(['Texto', 'de', '1', '2026', 'ab)', '182.644', '1.963.726', 'R$', ''])('"%s" é texto comum', (word) => {
    expect(parseMarker(word)).toBeNull()
  })
})

it('algarismos romanos', () => {
  expect(romanValue('xiv')).toBe(14)
  expect(romanValue('XCIX')).toBe(99)
})

it('"i)" depois de "h)" é letra; no começo, é romano', () => {
  const marker = parseMarker('i)')
  if (!marker) throw new Error('sem marcador')
  expect(marker.kind).toBe('lowerRoman')
  expect(continueSequence({ kind: 'lowerLetter', text: 'h)', value: 8 }, marker)).toMatchObject({ kind: 'lowerLetter', value: 9 })
  expect(continueSequence({ kind: 'lowerRoman', text: 'i)', value: 1 }, marker)).toBe(marker)
})

it('símbolos de fontes especiais viram caracteres comuns', () => {
  expect(plainBullet('', 'Symbol')).toBe('•')
  expect(plainBullet('', 'Wingdings')).toBe('▪')
  expect(plainBullet('', 'Wingdings')).toBe('✓')
  expect(plainBullet('–', 'Arial')).toBe('–')
})
