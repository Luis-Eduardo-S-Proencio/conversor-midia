/**
 * Estado do Editar imagem: o que vale para todas as fotos e o que é de cada uma. Uma mudança "em todas" apaga a
 * que uma foto tinha só para ela; uma foto nova já chega com o que vale para todas. Funções puras: sem React.
 */
import { orientedDimensions, type OrientationStep, applyStep } from '../../../core/image/orientation'
import { NEUTRAL_CONTENT, NEUTRAL_SHARED, turnContent, type PhotoContent, type PhotoEdit, type SharedEdit } from '../../../core/image/photo-edit'
import type { Dimensions } from '../../../core/image/resize'

export interface PhotoState extends PhotoContent {
  /** O que esta foto tem só para ela. */
  own: Partial<SharedEdit>
}

export interface EditorState {
  shared: SharedEdit
  photos: Readonly<Record<string, PhotoState>>
}

/** Onde uma mudança vale. */
export type Scope = 'all' | 'one'

/** Uma foto aberta: o identificador e as medidas dela, antes de qualquer giro. */
export interface PhotoRef {
  id: string
  size: Dimensions
}

export const EMPTY_STATE: EditorState = { shared: NEUTRAL_SHARED, photos: {} }

const NEW_PHOTO: PhotoState = { ...NEUTRAL_CONTENT, own: {} }

const photoOf = (state: EditorState, id: string): PhotoState => state.photos[id] ?? NEW_PHOTO

/** A receita completa de uma foto. */
export function editOf(state: EditorState, id: string): PhotoEdit {
  const { own, ...content } = photoOf(state, id)
  return { ...state.shared, ...own, ...content }
}

const withPhoto = (state: EditorState, id: string, photo: PhotoState): EditorState => ({ ...state, photos: { ...state.photos, [id]: photo } })

export function changeContent(state: EditorState, id: string, changes: Partial<PhotoContent>): EditorState {
  return withPhoto(state, id, { ...photoOf(state, id), ...changes })
}

function withoutKeys(own: Partial<SharedEdit>, keys: readonly string[]): Partial<SharedEdit> {
  return Object.fromEntries(Object.entries(own).filter(([key]) => !keys.includes(key)))
}

export function changeShared(state: EditorState, id: string, scope: Scope, changes: Partial<SharedEdit>): EditorState {
  if (scope === 'one') {
    const photo = photoOf(state, id)
    return withPhoto(state, id, { ...photo, own: { ...photo.own, ...changes } })
  }
  const keys = Object.keys(changes)
  return {
    shared: { ...state.shared, ...changes },
    photos: Object.fromEntries(Object.entries(state.photos).map(([key, photo]) => [key, { ...photo, own: withoutKeys(photo.own, keys) }])),
  }
}

/**
 * Gira ou espelha, e o recorte, as áreas e os elementos de cada foto vão junto. Em todas, cada foto gira a partir
 * de como ela está: a que já tinha sido acertada sozinha não perde o acerto.
 */
export function orient(state: EditorState, photos: readonly PhotoRef[], id: string, scope: Scope, step: OrientationStep): EditorState {
  const turned = scope === 'all' ? photos : photos.filter((photo) => photo.id === id)
  const next = { ...state.photos }
  for (const photo of turned) {
    const current = photoOf(state, photo.id)
    const { orientation } = editOf(state, photo.id)
    const content = turnContent(current, orientedDimensions(photo.size, orientation), step)
    const ownTurn = scope === 'one' || current.own.orientation !== undefined
    next[photo.id] = { ...content, own: ownTurn ? { ...current.own, orientation: applyStep(orientation, step) } : current.own }
  }
  return { shared: scope === 'all' ? { ...state.shared, orientation: applyStep(state.shared.orientation, step) } : state.shared, photos: next }
}

/**
 * A edição que voltou de um rascunho, com as fotos nos identificadores novos (`ids`: do antigo para o novo). Os
 * próximos elementos continuam a contagem: um número repetido confundiria dois deles.
 */
export function recoverState(state: EditorState, ids: ReadonlyMap<string, string>): EditorState {
  const photos = Object.fromEntries(Object.entries(state.photos).flatMap(([id, photo]) => (ids.has(id) ? [[ids.get(id), photo]] : [])))
  for (const { elements, regions } of Object.values(state.photos)) {
    for (const { id } of [...elements, ...regions]) lastId = Math.max(lastId, Number(/\d+$/.exec(id)?.[0] ?? 0))
  }
  return { ...state, photos }
}

let lastId = 0

/** Identificador de um elemento ou área novos. */
export const nextId = (): string => `elemento-${++lastId}`
