import { useEffect, useRef, useState } from 'react'
import { useToast } from '../../../../components/ui/toast-context'
import { within, totalLength, type TimeRange } from '../../../../core/audio/ranges'
import { MUSIC_LIMITS, moveMusic, setMusicEdge, type VideoMusic } from '../../../../core/video/music'
import { addSilence, removeSilence, type VideoProject } from '../../../../core/video/project'
import { TEXT_LIMITS, freePlace, newText, type VideoText } from '../../../../core/video/text'
import { keepTextTimes, movedTexts, textPart, textSpan } from '../../../../core/video/text-parts'
import {
  MIN_PART_SECONDS,
  clampHold,
  cutRange,
  duplicatePiece,
  editedDuration,
  freezeAt,
  isFreeze,
  keepRange,
  movePieceTo,
  newSpanAt,
  pieceLength,
  pieceOffsets,
  removeSelection,
  selectPiece,
  sourceSpan,
  sourceTimeAt,
  splitAt,
  updatePiece,
  type Edge,
  type Edit,
  type Piece,
} from '../../../../core/video/timeline'
import type { ProjectPlayer } from '../project-player'
import { buzz, type LaneBlock, type Picked } from './lanes'

interface PhoneEditOptions {
  project: VideoProject
  /** Duração do original e do vídeo editado, e o ponto da linha em cada um. */
  duration: number
  total: number
  time: number
  sourceTime: number
  playing: boolean
  player: ProjectPlayer
  change: (next: (present: VideoProject) => VideoProject, group?: string) => void
  endGroup: () => void
  picked: Picked | null
  onPick: (picked: Picked | null) => void
  /** O painel aberto, e abrir outro (`null`: fechar). */
  active: string | null
  onOpen: (panel: string | null) => void
}

export type PhoneEdit = ReturnType<typeof usePhoneEdit>

/** Um pouco para dentro da parte: na emenda exata, o player mostra a vizinha. */
const INSIDE = 0.05
/** O último quadro de um trecho (no fim exato já começa o seguinte). */
const LAST = 0.04

const textGroup = (id: number) => `texto-${id}`

/** O que se faz com o dedo no Editar vídeo: cada ação muda o projeto num passo de desfazer e diz, num aviso curto, o que fez. */
export function usePhoneEdit({ project, duration, total, time, sourceTime, playing, player, change, endGroup, picked, onPick, active, onOpen }: PhoneEditOptions) {
  const toast = useToast()
  const { cut, texts, sound } = project
  const { pieces } = cut
  const offsets = pieceOffsets(pieces)
  const piece = picked?.kind === 'video' ? pieces.find((item) => item.id === picked.id) : undefined
  const text = picked?.kind === 'text' ? texts.find((item) => item.id === picked.id) : undefined
  const music = picked?.kind === 'music' ? sound.music.find((item) => item.id === picked.id) : undefined
  /** A pergunta depois de trocar a ordem: como estavam as partes e os textos. */
  const [asking, setAsking] = useState<{ pieces: readonly Piece[]; texts: readonly VideoText[]; id: number } | null>(null)

  const say = (message: string) => toast({ message })
  const cutTo = (next: Edit, group?: string) => change((present) => ({ ...present, cut: next }), group)
  const changeText = (id: number, update: (item: VideoText) => VideoText) => change((present) => ({ ...present, texts: present.texts.map((item) => (item.id === id ? update(item) : item)) }), textGroup(id))
  const changeMusic = (id: number, update: (item: VideoMusic) => VideoMusic, group: string) =>
    change((present) => ({ ...present, sound: { ...present.sound, music: present.sound.music.map((item) => (item.id === id ? update(item) : item)) } }), `musica-${id}-${group}`)

  // O player só conhece o vídeo novo depois que a tela o recebe: a linha vai ao lugar no fim da atualização.
  const landing = useRef<number | null>(null)
  useEffect(() => {
    if (landing.current === null) return
    player.seek(landing.current)
    landing.current = null
  })
  const land = (at: number) => {
    landing.current = at
  }

  /* A marca de Cortar: a faixa roxa, em tempo do vídeo editado. Quando o vídeo muda de tamanho, ela recomeça no meio. */
  const [stored, setStored] = useState<(TimeRange & { total: number }) | null>(null)
  const mark: TimeRange = stored && Math.abs(stored.total - total) < 1e-6 ? stored : { start: total * 0.3, end: total * 0.6 }
  const cutting = active === 'cortar'
  const setMark = (next: TimeRange, edge: Edge) => {
    setStored({ ...next, total })
    player.seek(edge === 'start' ? next.start : Math.max(next.start, next.end - LAST))
  }

  /* Tocar: em Cortar, só a parte marcada */
  const stopAt = useRef<number | null>(null)
  useEffect(() => {
    const limit = stopAt.current
    if (!playing || limit === null || time < limit) return
    stopAt.current = null
    player.pause()
    player.seek(Math.max(0, limit - LAST))
  }, [playing, time, player])
  function togglePlay() {
    if (playing) return player.pause()
    stopAt.current = cutting ? mark.end : null
    if (cutting && (time < mark.start || time >= mark.end - INSIDE)) player.seek(mark.start)
    player.play()
  }

  /** Escolher uma coisa larga a outra; um texto ou uma música fora da linha leva a linha até onde começa. */
  function pick(next: Picked | null) {
    player.pause()
    endGroup()
    onPick(next)
    onOpen(null)
    if (next?.kind === 'text') {
      const item = texts.find((entry) => entry.id === next.id)
      const span = item && textSpan(pieces, item)
      if (item && span && !(sourceTime >= item.start && sourceTime < item.end)) player.seek(Math.min(total, span.start + INSIDE))
    } else if (next?.kind === 'music') {
      const item = sound.music.find((entry) => entry.id === next.id)
      if (item && !(time >= item.start && time < item.end)) player.seek(Math.min(total, item.start))
    }
  }

  function open(panel: string) {
    player.pause()
    endGroup()
    if (panel === 'cortar') {
      onPick(null)
      player.seek(mark.start)
    }
    onOpen(panel)
  }

  /** A parte embaixo da linha: a que Ordem, Ao contrário e Imagens usam quando nada está escolhido. */
  const pickUnderLine = () => {
    const under = pieces[sourceTimeAt(pieces, time).index]
    if (!picked && under) onPick({ kind: 'video', id: under.id })
  }

  /* Partes do vídeo */

  function split() {
    const { index } = sourceTimeAt(pieces, time)
    const next = splitAt(cut, time)
    const second = next?.pieces[index + 1]
    if (!next || !second) return say('Aqui já está dividido. Arraste o vídeo até outro ponto.')
    player.pause()
    endGroup()
    cutTo(next)
    onPick({ kind: 'video', id: second.id })
    buzz()
    say('Dividido em duas partes. Toque na que deseja mudar ou excluir.')
  }

  function trim(next: Edit, id: number, side: Edge) {
    cutTo(next, `aparar-${id}-${side}`)
    const index = next.pieces.findIndex((item) => item.id === id)
    const from = pieceOffsets(next.pieces)[index] ?? 0
    const length = next.pieces[index] ? pieceLength(next.pieces[index]) : 0
    land(side === 'start' ? from + 0.001 : from + Math.max(0, length - LAST))
  }

  function duplicate() {
    if (piece) {
      const result = duplicatePiece(cut, piece.id)
      if (!result) return
      endGroup()
      cutTo(result.edit)
      onPick({ kind: 'video', id: result.id })
      land((pieceOffsets(result.edit.pieces)[result.edit.pieces.findIndex((item) => item.id === result.id)] ?? 0) + INSIDE)
      say('Parte duplicada, logo depois da original.')
    } else if (text) duplicateText(text.id)
    else if (music) {
      if (sound.music.length >= MUSIC_LIMITS.maxCount) return say(`O limite é de ${MUSIC_LIMITS.maxCount} áudios por vídeo.`)
      const id = sound.nextMusicId
      const length = music.end - music.start
      // Depois da original quando cabe; senão, no mesmo lugar, noutra linha.
      const copy = { ...(music.end + length <= total + 0.01 ? moveMusic(music, music.end, total) : music), id }
      endGroup()
      change((present) => ({ ...present, sound: { ...present.sound, music: [...present.sound.music, copy], nextMusicId: id + 1 } }))
      onPick({ kind: 'music', id })
      say('Áudio duplicado.')
    }
  }

  function remove() {
    if (piece) {
      const selection = selectPiece(cut, piece.id)
      const next = selection && removeSelection(cut, selection)
      if (!next) return say('Deixe pelo menos um pedaço do vídeo.')
      endGroup()
      cutTo(next)
      land(Math.min(time, editedDuration(next.pieces)))
    } else if (text) change((present) => ({ ...present, texts: present.texts.filter((item) => item.id !== text.id) }))
    else if (music) change((present) => ({ ...present, sound: { ...present.sound, music: present.sound.music.filter((item) => item.id !== music.id) } }))
    else return
    endGroup()
    onPick(null)
    onOpen(null)
    say('Excluído. A seta de cima desfaz.')
  }

  const isMuted = (item: Piece) => !isFreeze(item) && totalLength(within(sound.silences, item)) > item.end - item.start - 0.02
  function toggleMute() {
    if (!piece) return
    const muted = isMuted(piece)
    change((present) => ({ ...present, sound: (muted ? removeSilence : addSilence)(present.sound, piece, duration) }))
    say(muted ? 'Esta parte voltou a ter áudio.' : 'Esta parte ficou sem áudio.')
  }

  const setSpeed = (speed: number) => {
    if (!piece || isFreeze(piece)) return
    const next = updatePiece(cut, piece.id, (item) => ({ ...item, speed }))
    cutTo(next)
    land((offsets[pieces.indexOf(piece)] ?? 0) + INSIDE)
  }
  const setHold = (hold: number) => piece && cutTo(updatePiece(cut, piece.id, (item) => ({ ...item, hold: clampHold(hold) })), 'tempo-parado')

  function freeze() {
    const result = freezeAt(cut, time)
    if (!result) return say('Aqui a imagem já está parada. Arraste o vídeo até outro ponto.')
    player.pause()
    endGroup()
    cutTo(result.edit)
    onPick({ kind: 'video', id: result.id })
    land((pieceOffsets(result.edit.pieces)[result.edit.pieces.findIndex((item) => item.id === result.id)] ?? 0) + INSIDE)
    onOpen('parte-tempo')
    say('Quadro congelado por 2 segundos.')
  }

  /* Cortar */

  function cutMark(keep: boolean) {
    const { start, end } = mark
    if (!keep && end - start > total - MIN_PART_SECONDS) return say('Deixe pelo menos um pedaço do vídeo.')
    const next = keep ? keepRange(cut, start, end) : cutRange(cut, start, end)
    if (!next) return say('Deixe pelo menos um pedaço do vídeo.')
    player.pause()
    endGroup()
    cutTo(next)
    setStored(null)
    land(keep ? 0 : Math.min(start, editedDuration(next.pieces)))
    buzz()
    say(keep ? 'Ficou só a parte marcada. A seta de cima desfaz.' : 'Parte removida. A seta de cima desfaz.')
  }

  /* Ordem */

  /** Leva a linha à parte que mudou de lugar, de preferência a um texto dela: é ele que a pessoa quer conferir. */
  function showPart(after: readonly Piece[], shownTexts: readonly VideoText[], id: number) {
    const index = after.findIndex((item) => item.id === id)
    const own = shownTexts.find((item) => textPart(after, item) === index)
    const span = own && textSpan(after, own)
    land(span ? span.start + INSIDE : (pieceOffsets(after)[index] ?? 0) + INSIDE)
  }

  /** Tocar num quadro da ordem mostra a parte, sem fechar o painel. */
  function showPiece(id: number) {
    player.pause()
    onPick({ kind: 'video', id })
    player.seek((offsets[pieces.findIndex((item) => item.id === id)] ?? 0) + INSIDE)
  }

  /** Os textos vão junto com as partes; quando algum muda de momento, a pessoa pode preferir deixá-lo onde estava. */
  function reorder(id: number, to: number) {
    const next = movePieceTo(cut, id, to)
    if (!next) return
    player.pause()
    endGroup()
    cutTo(next, 'ordem')
    onPick({ kind: 'video', id })
    showPart(next.pieces, texts, id)
    if (movedTexts(texts, pieces, next.pieces).length > 0) setAsking({ pieces, texts, id })
    else endGroup()
  }
  function answerOrder(together: boolean) {
    if (!asking) return
    setAsking(null)
    if (!together) {
      change((present) => ({ ...present, texts: keepTextTimes(asking.texts, asking.pieces, present.cut.pieces) }), 'ordem')
      land((offsets[pieces.findIndex((item) => item.id === asking.id)] ?? 0) + INSIDE)
    }
    endGroup()
    say(together ? 'Os textos foram junto com as partes.' : 'Os textos ficaram no tempo de antes.')
  }

  /* Textos */

  const fullTexts = () => {
    const full = texts.length >= TEXT_LIMITS.maxTexts
    if (full) say(`O limite é de ${TEXT_LIMITS.maxTexts} textos por vídeo.`)
    return full
  }

  function addText() {
    if (fullTexts()) return
    player.pause()
    endGroup()
    const at = Math.max(0, Math.min(time, total - TEXT_LIMITS.defaultDuration))
    const span = newSpanAt(pieces, at, TEXT_LIMITS.defaultDuration, TEXT_LIMITS.leastDuration)
    const range = { start: span.start, end: Math.min(duration, span.end) }
    const item = { ...newText(project.nextTextId, range.start, duration), ...range, y: freePlace(texts, range) }
    // Escrever no texto novo faz parte do mesmo passo: desfazer tira o texto inteiro.
    change((present) => ({ ...present, texts: [...present.texts, item], nextTextId: item.id + 1 }), textGroup(item.id))
    onPick({ kind: 'text', id: item.id })
    if (!(sourceTime >= item.start && sourceTime < item.end)) {
      const shown = textSpan(pieces, item)
      if (shown) land(Math.max(shown.start, shown.end - INSIDE))
    }
    onOpen('texto-escrever')
  }

  function duplicateText(id: number) {
    const source = texts.find((item) => item.id === id)
    if (!source || fullTexts()) return
    endGroup()
    const copy = { ...source, id: project.nextTextId, y: freePlace(texts, source) }
    change((present) => ({ ...present, texts: [...present.texts, copy], nextTextId: copy.id + 1 }))
    onPick({ kind: 'text', id: copy.id })
    say('Texto duplicado. Arraste para o lugar que quiser.')
  }

  function removeText(id: number) {
    endGroup()
    change((present) => ({ ...present, texts: present.texts.filter((item) => item.id !== id) }))
    onPick(null)
    onOpen(null)
    say('Excluído. A seta de cima desfaz.')
  }

  /** Um texto sem nenhuma letra não aparece no vídeo: ao terminar de escrever, ele sai. */
  function dropEmptyTexts() {
    const empty = texts.find((item) => item.text.trim() === '')
    if (!empty) return
    change((present) => ({ ...present, texts: present.texts.filter((item) => item.text.trim() !== '') }), textGroup(empty.id))
    endGroup()
    if (text && text.text.trim() === '') onPick(null)
  }

  /* Quando o texto aparece e quando a música toca, em tempo do vídeo editado */

  function setTextSpan(id: number, span: TimeRange, moving: boolean) {
    changeText(id, (item) => ({ ...item, ...sourceSpan(pieces, span.start, span.end, moving) }))
  }
  function setMusicSpan(id: number, span: TimeRange, mode: 'move' | Edge) {
    changeMusic(id, (item) => (mode === 'move' ? moveMusic(item, span.start, total) : setMusicEdge(item, mode, span[mode], total)), mode)
  }

  function dragBlock(block: LaneBlock, span: TimeRange, mode: 'move' | Edge) {
    if (block.kind === 'text') setTextSpan(block.id, span, mode === 'move')
    else setMusicSpan(block.id, span, mode)
  }

  const textTime: TimeRange = (text && textSpan(pieces, text)) ?? { start: 0, end: Math.min(total, TEXT_LIMITS.defaultDuration) }
  const musicTime: TimeRange = music ? { start: music.start, end: Math.min(music.end, total) } : { start: 0, end: total }

  /** Os campos de Tempo: as duas pontas andam juntas (mover) ou uma só. */
  function setWhen(span: TimeRange) {
    const now = text ? textTime : musicTime
    const moving = Math.abs(span.end - span.start - (now.end - now.start)) < 1e-6
    const side: Edge = Math.abs(span.start - now.start) > 1e-6 ? 'start' : 'end'
    if (text) setTextSpan(text.id, span, moving)
    else if (music) setMusicSpan(music.id, span, moving ? 'move' : side)
    endGroup()
    // A linha acompanha, para a pessoa ver o texto aparecer ou sumir.
    if (time < span.start || time >= span.end) player.seek(side === 'start' ? Math.min(total, span.start + 0.001) : Math.max(span.start, span.end - INSIDE))
  }
  function setEverywhere() {
    if (text) changeText(text.id, (item) => ({ ...item, start: 0, end: duration }))
    else if (music) changeMusic(music.id, (item) => setMusicEdge(setMusicEdge(item, 'start', 0, total), 'end', total, total), 'tudo')
    endGroup()
  }

  return {
    picked, piece, text, music, mark, asking, textTime, musicTime,
    pick, open, pickUnderLine, togglePlay, setMark, cutMark, split, trim, duplicate, remove, freeze, toggleMute, isMuted, setSpeed, setHold,
    showPiece, reorder, answerOrder, addText, duplicateText, removeText, dropEmptyTexts, changeText, dragBlock, setWhen, setEverywhere, endGroup, say,
  }
}
