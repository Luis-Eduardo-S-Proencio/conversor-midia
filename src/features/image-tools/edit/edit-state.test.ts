import { describe, expect, it } from 'vitest'
import { NEUTRAL_EDIT, NO_BORDER } from '../../../core/image/photo-edit'
import { NEUTRAL_LOOK } from '../../../core/image/look'
import { EMPTY_STATE, changeContent, changeShared, editOf, nextId, orient } from './edit-state'
import { EXPORT_CHECKS, EXPORT_DEFAULTS, keepsOriginal, type PhotoFile } from './export-photos'

const PHOTOS = [
  { id: 'a', size: { width: 400, height: 300 } },
  { id: 'b', size: { width: 100, height: 200 } },
]
const bright = { ...NEUTRAL_LOOK, brightness: 30 }
const dark = { ...NEUTRAL_LOOK, brightness: -30 }

describe('esta ou todas', () => {
  it('foto sem nada começa neutra', () => {
    expect(editOf(EMPTY_STATE, 'a')).toEqual(NEUTRAL_EDIT)
  })

  it('em todas: vale para as abertas e para as que chegarem depois', () => {
    const state = changeShared(EMPTY_STATE, 'a', 'all', { look: bright })
    for (const id of ['a', 'b', 'nova']) expect(editOf(state, id).look).toEqual(bright)
  })

  it('só esta: as outras não mudam, e as outras partes continuam as de todas', () => {
    const state = changeShared(changeShared(EMPTY_STATE, 'a', 'one', { look: dark }), 'b', 'all', { blur: 10 })
    expect(editOf(state, 'a')).toMatchObject({ look: dark, blur: 10 })
    expect(editOf(state, 'b')).toMatchObject({ look: NEUTRAL_LOOK, blur: 10 })
  })

  it('em todas depois de "só esta": passa por cima do que a foto tinha só para ela, e só naquilo', () => {
    let state = changeShared(EMPTY_STATE, 'a', 'one', { look: dark, border: { ...NO_BORDER, width: 5 } })
    state = changeShared(state, 'b', 'all', { look: bright })
    expect(editOf(state, 'a')).toMatchObject({ look: bright, border: { width: 5 } })
  })

  it('recorte, áreas e elementos são de cada foto', () => {
    const state = changeContent(EMPTY_STATE, 'a', { crop: { x: 0, y: 0, width: 10, height: 10 } })
    expect(editOf(state, 'a').crop).not.toBeNull()
    expect(editOf(state, 'b').crop).toBeNull()
  })
})

describe('girar', () => {
  const right = { quarterTurns: 1, mirrored: false }

  it('todas giram, com o recorte de cada uma', () => {
    const cropped = changeContent(EMPTY_STATE, 'a', { crop: { x: 0, y: 0, width: 40, height: 30 } })
    const state = orient(cropped, PHOTOS, 'a', 'all', 'rotate-right')
    expect(editOf(state, 'a')).toMatchObject({ orientation: right, crop: { x: 270, y: 0, width: 30, height: 40 } })
    expect(editOf(state, 'b').orientation).toEqual(right)
    expect(editOf(state, 'nova').orientation).toEqual(right)
  })

  it('a que já tinha sido acertada sozinha gira a partir de como está', () => {
    const own = orient(EMPTY_STATE, PHOTOS, 'a', 'one', 'rotate-right')
    expect(editOf(own, 'b').orientation).toEqual({ quarterTurns: 0, mirrored: false })
    const all = orient(own, PHOTOS, 'b', 'all', 'rotate-right')
    expect(editOf(all, 'a').orientation.quarterTurns).toBe(2)
    expect(editOf(all, 'b').orientation.quarterTurns).toBe(1)
  })

  it('girar duas vezes usa as medidas já giradas', () => {
    const cropped = changeContent(EMPTY_STATE, 'a', { crop: { x: 0, y: 0, width: 40, height: 30 } })
    const twice = orient(orient(cropped, PHOTOS, 'a', 'one', 'rotate-right'), PHOTOS, 'a', 'one', 'rotate-right')
    expect(editOf(twice, 'a').crop).toEqual({ x: 360, y: 270, width: 40, height: 30 })
  })
})

describe('exportação', () => {
  const photo: PhotoFile = { id: 'a', file: new File([], 'foto.jpg'), kind: 'jpeg', status: 'ready', info: { width: 400, height: 300 } }

  it('sem mudança nenhuma, a original não é regravada', () => {
    expect(keepsOriginal(photo, EMPTY_STATE, EXPORT_DEFAULTS)).toBe(true)
    expect(keepsOriginal(photo, EMPTY_STATE, { ...EXPORT_DEFAULTS, format: 'webp' })).toBe(false)
    expect(keepsOriginal(photo, EMPTY_STATE, { ...EXPORT_DEFAULTS, quality: 60 })).toBe(false)
    expect(keepsOriginal(photo, changeShared(EMPTY_STATE, 'a', 'all', { blur: 5 }), EXPORT_DEFAULTS)).toBe(false)
  })

  it('opções guardadas de outra versão não valem', () => {
    expect(EXPORT_CHECKS.format('tiff')).toBe(false)
    expect(EXPORT_CHECKS.format('avif')).toBe(true)
    expect(EXPORT_CHECKS.quality(5)).toBe(false)
    expect(EXPORT_CHECKS.quality('90')).toBe(false)
    expect(EXPORT_CHECKS.quality(80)).toBe(true)
  })

  it('identificadores não se repetem', () => {
    expect(nextId()).not.toBe(nextId())
  })
})
