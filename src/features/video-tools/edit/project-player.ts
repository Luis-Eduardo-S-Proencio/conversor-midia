/**
 * Prévia do Editar vídeo: toca o vídeo como ele vai ficar, sem processar nada. Cada vídeo aberto tem o seu player,
 * e o do pedaço da vez toca o vídeo dele, pulando as partes excluídas e na velocidade de cada pedaço (o navegador
 * mantém o tom do som); um segundo player
 * toca os pedaços ao contrário, a partir de uma cópia leve já invertida (feita no Worker; enquanto ela não fica
 * pronta, o principal mostra os quadros de trás para a frente, sem som); o quadro parado fica na tela pelo tempo
 * dele. O som segue o projeto: mudo sem o som do vídeo e nos trechos silenciados (ou com o bip), e os áudios
 * adicionados tocam junto, cada um no trecho dele, com o volume, a subida e a descida. Cada áudio tem o seu player,
 * criado pouco antes do trecho e desfeito depois dele (assim, muitos áudios não pesam na prévia).
 */
import { clipEdges, clipPieces, pieceClip, type VideoClip } from '../../../core/video/clips'
import { musicGain, musicPosition, musicTiming, originalGain, type VideoMusic } from '../../../core/video/music'
import type { VideoSound } from '../../../core/video/project'
import { editedDuration, editedTimeAt, isFreeze, pieceLength, pieceOffsets, sourceAt, sourceTimeAt, type Piece } from '../../../core/video/timeline'

/** Cópia invertida de um trecho da fila dos vídeos: o tempo `t` dela mostra o instante `end − t` da fila. */
export interface ReverseProxy {
  start: number
  end: number
  url: string
}

export interface PlaybackInput {
  pieces: readonly Piece[]
  sound: VideoSound
  /** Os vídeos abertos, na ordem da fila: os tempos dos pedaços são dela. */
  clips: readonly VideoClip[]
  /** Toca o original (os vídeos inteiros, um depois do outro), sem nenhuma mudança. */
  original: boolean
  proxies: readonly ReverseProxy[]
}

/** Qual player está à vista: o do vídeo da vez (`clip`, a posição na fila) ou o da cópia invertida. */
export interface PlayerView {
  clip: number
  reversed: boolean
}

export const MAIN_VIEW: PlayerView = { clip: 0, reversed: false }

interface Listener {
  time: (time: number) => void
  playing: (playing: boolean) => void
  view: (view: PlayerView) => void
}

type Driver = 'main' | 'proxy' | 'clock'

/** O pedaço tocando e quem dá o tempo: um dos players ou o relógio (quadro parado, ao contrário sem a cópia). */
interface Segment {
  index: number
  driver: Driver
  /** Para o relógio: quando ele começou e de que ponto do vídeo editado. */
  startedAt: number
  from: number
}

/** A emenda é tratada um pouco antes do fim do pedaço: o player avança aos saltos de um quadro. */
const SEAM_MARGIN = 0.02
/** Áudio adicionado mais longe que isso do ponto certo volta para o lugar. */
const RESYNC = 0.3
/** O player de um áudio adicionado é criado este tempo antes do trecho (para já estar carregado)... */
const MUSIC_AHEAD = 1.5
/** ...e desfeito quando o ponto fica longe do trecho. */
const MUSIC_KEEP = 4
/** O bip dos trechos silenciados, como no arquivo. */
const BEEP = { frequency: 1000, level: 0.25 }

/** A cópia invertida que cobre o pedaço, se pronta. */
export const proxyFor = (proxies: readonly ReverseProxy[], piece: Pick<Piece, 'start' | 'end'>) =>
  proxies.find((proxy) => proxy.start <= piece.start + 1e-3 && proxy.end >= piece.end - 1e-3)

function seekTo(element: HTMLMediaElement, time: number) {
  if (Math.abs(element.currentTime - time) > 0.001) element.currentTime = time
}

function setSource(element: HTMLMediaElement, url: string) {
  if (element.dataset.src === url) return
  element.dataset.src = url
  element.src = url
}

export class ProjectPlayer {
  /** O player de cada vídeo aberto, pelo identificador dele. */
  private readonly mains = new Map<string, HTMLVideoElement>()
  private reversed: HTMLVideoElement | null = null
  /** O player de cada áudio adicionado em uso, pelo identificador dele. */
  private readonly tracks = new Map<number, { element: HTMLAudioElement; file: Blob; url: string }>()
  private input: PlaybackInput
  private edges: number[]
  /** O original: um pedaço inteiro por vídeo. */
  private whole: Piece[]
  private readonly listener: Listener
  private time = 0
  private playing = false
  private segment: Segment | null = null
  private frame = 0
  private beep: { context: AudioContext; gain: GainNode } | null = null
  private view: PlayerView = MAIN_VIEW

  constructor(input: PlaybackInput, listener: Listener) {
    this.input = input
    this.listener = listener
    this.edges = clipEdges(input.clips)
    this.whole = clipPieces(this.edges, 0, 1)
  }

  readonly attachMain = (id: string, element: HTMLVideoElement | null) => {
    if (element) this.mains.set(id, element)
    else this.mains.delete(id)
  }

  readonly attachReversed = (element: HTMLVideoElement | null) => {
    this.reversed = element
  }

  /** Os pedaços que tocam: os do vídeo editado (ou o original inteiro, comparando). */
  private played(): readonly Piece[] {
    return this.input.original ? this.whole : this.input.pieces
  }

  /** Duração do que toca agora. */
  private total() {
    return editedDuration(this.played())
  }

  /** O vídeo de um pedaço: a posição na fila e o player dele (se já está na tela). */
  private clipOf(piece: Piece): { clip: number; element: HTMLVideoElement | undefined; offset: number } {
    const clip = pieceClip(this.edges, piece)
    const id = this.input.clips[clip]?.id
    return { clip, element: id === undefined ? undefined : this.mains.get(id), offset: this.edges[clip] ?? 0 }
  }

  /** Só o player do vídeo da vez toca. */
  private pauseOthers(element: HTMLVideoElement | undefined) {
    for (const other of this.mains.values()) if (other !== element) other.pause()
  }

  /** O projeto mudou: parado, o player já mostra o quadro do ponto da linha, como ficou. */
  setInput(input: PlaybackInput) {
    const previous = this.input
    this.input = input
    if (input.clips !== previous.clips) {
      this.edges = clipEdges(input.clips)
      this.whole = clipPieces(this.edges, 0, 1)
    }
    if (input.sound.music !== previous.sound.music) this.releaseTracks((id, file) => !input.sound.music.some((music) => music.id === id && music.file === file))
    const changed = input.pieces !== previous.pieces || input.original !== previous.original || input.proxies !== previous.proxies || input.clips !== previous.clips
    if (!changed) return
    if (this.playing) this.pause()
    // Comparando com o original, o ponto continua no mesmo quadro: o tempo passa a ser o do original (e volta).
    if (input.original !== previous.original) this.time = input.original ? sourceTimeAt(previous.pieces, this.time).time : editedTimeAt(input.pieces, this.time)
    this.time = Math.min(this.time, this.total())
    this.listener.time(this.time)
    this.display(this.time)
  }

  private show(clip: number, reversed: boolean) {
    if (clip === this.view.clip && reversed === this.view.reversed) return
    this.view = { clip, reversed }
    this.listener.view(this.view)
  }

  /** Mostra, parado, o quadro de um ponto (do vídeo editado; do original, comparando). */
  private display(time: number) {
    const { reversed } = this
    const pieces = this.played()
    const { index, time: source } = sourceTimeAt(pieces, time)
    const piece = pieces[index]
    if (!piece) return
    const { clip, element, offset } = this.clipOf(piece)
    const ready = piece.reverse ? proxyFor(this.input.proxies, piece) : undefined
    if (ready && reversed) {
      setSource(reversed, ready.url)
      seekTo(reversed, ready.end - source)
    }
    this.show(clip, Boolean(ready && reversed))
    if (element) seekTo(element, source - offset)
  }

  readonly seek = (time: number) => {
    if (this.playing) this.pause()
    this.time = Math.min(this.total(), Math.max(0, time))
    this.listener.time(this.time)
    this.display(this.time)
  }

  readonly play = () => {
    if (this.playing || this.mains.size === 0) return
    const total = this.total()
    const from = this.time >= total - SEAM_MARGIN ? 0 : this.time
    this.prepareBeep()
    this.playing = true
    this.listener.playing(true)
    this.time = from
    this.listener.time(from)
    this.enter(from)
    // Os áudios do ponto começam ainda no toque da pessoa (alguns navegadores só deixam tocar assim).
    this.syncSound(from)
    this.frame = requestAnimationFrame(this.tick)
  }

  readonly pause = () => {
    cancelAnimationFrame(this.frame)
    const wasPlaying = this.playing
    this.playing = false
    this.segment = null
    this.pauseOthers(undefined)
    this.reversed?.pause()
    for (const { element } of this.tracks.values()) element.pause()
    this.setBeep(false)
    if (wasPlaying) this.listener.playing(false)
  }

  dispose() {
    this.pause()
    this.releaseTracks(() => true)
    void this.beep?.context.close()
    this.beep = null
  }

  private stopOnRefusal = () => {
    // O navegador recusou tocar (ex.: interrompido por outra mídia): volta ao estado parado.
    if (this.playing) this.pause()
  }

  /** Começa a tocar o pedaço do ponto `time` do vídeo editado. */
  private enter(time: number) {
    const { reversed } = this
    const pieces = this.played()
    const now = performance.now()
    const { index, time: source } = sourceTimeAt(pieces, time)
    const piece = pieces[index]
    if (!piece) return
    const { clip, element, offset } = this.clipOf(piece)
    this.pauseOthers(element)
    const ready = piece.reverse ? proxyFor(this.input.proxies, piece) : undefined
    if (!element || isFreeze(piece) || (piece.reverse && !ready) || (ready && !reversed)) {
      element?.pause()
      reversed?.pause()
      this.show(clip, false)
      if (element) seekTo(element, source - offset)
      this.segment = { index, driver: 'clock', startedAt: now, from: time }
    } else if (ready && reversed) {
      element.pause()
      this.show(clip, true)
      setSource(reversed, ready.url)
      reversed.playbackRate = piece.speed
      seekTo(reversed, ready.end - source)
      reversed.play().catch(this.stopOnRefusal)
      this.segment = { index, driver: 'proxy', startedAt: now, from: time }
    } else {
      reversed?.pause()
      this.show(clip, false)
      element.playbackRate = piece.speed
      if (Math.abs(element.currentTime - (source - offset)) > 0.05) element.currentTime = source - offset
      element.play().catch(this.stopOnRefusal)
      this.segment = { index, driver: 'main', startedAt: now, from: time }
    }
  }

  /** Fim do vídeo: para no último ponto. */
  private finish(total: number) {
    this.pause()
    this.time = total
    this.listener.time(total)
    this.display(total)
  }

  private readonly tick = () => {
    if (!this.playing) return
    const { reversed, segment } = this
    if (!segment) return
    const pieces = this.played()
    const piece = pieces[segment.index]
    if (!piece) return this.finish(this.total())
    const { element, offset: start } = this.clipOf(piece)
    const offset = pieceOffsets(pieces)[segment.index] ?? 0
    const length = pieceLength(piece)
    const ready = proxyFor(this.input.proxies, piece)
    let time: number
    if (segment.driver === 'main' && element) time = element.ended ? offset + length : offset + Math.max(0, element.currentTime + start - piece.start) / piece.speed
    else if (segment.driver === 'proxy' && reversed && ready) time = offset + Math.max(0, reversed.currentTime - (ready.end - piece.end)) / piece.speed
    else {
      time = segment.from + (performance.now() - segment.startedAt) / 1000
      // Ao contrário, sem a cópia pronta: o player do vídeo mostra os quadros de trás para a frente.
      if (piece.reverse && element && !element.seeking) seekTo(element, sourceAt(piece, time - offset) - start)
    }
    const margin = segment.driver === 'clock' ? 0 : SEAM_MARGIN * Math.max(1, piece.speed)
    if (time >= offset + length - margin) {
      if (segment.index + 1 >= pieces.length) return this.finish(this.total())
      time = offset + length
      this.enter(time)
    }
    this.time = time
    this.listener.time(time)
    this.syncSound(time)
    this.frame = requestAnimationFrame(this.tick)
  }

  /** O som do ponto: mudo ou não, o bip e os áudios adicionados no lugar e no volume certos. */
  private syncSound(time: number) {
    const { reversed, segment } = this
    const { sound, clips, original } = this.input
    const pieces = this.played()
    const { index, time: source } = sourceTimeAt(pieces, time)
    const piece = pieces[index]
    const { clip, element: main } = piece ? this.clipOf(piece) : { clip: 0, element: undefined }
    for (const other of this.mains.values()) if (other !== main) other.muted = true
    if (original) {
      if (main) {
        main.muted = false
        main.volume = 1
      }
      for (const { element } of this.tracks.values()) element.pause()
      this.setBeep(false)
      return
    }
    const total = this.total()
    const added = sound.music.map((music) => ({ music, timing: musicTiming(music, total) }))
    const mix = Math.min(1, originalGain(added.map(({ timing }) => timing), time))
    const silenced = sound.silences.some((range) => source >= range.start && source < range.end)
    const ownSound = (clips[clip]?.hasAudio ?? false) && sound.keep && mix > 0 && piece !== undefined && !isFreeze(piece)
    if (main) {
      main.muted = !(ownSound && !silenced && segment?.driver === 'main')
      main.volume = mix
    }
    if (reversed) {
      reversed.muted = !(ownSound && !silenced && segment?.driver === 'proxy')
      reversed.volume = mix
    }
    this.setBeep(ownSound && silenced && sound.beep)

    for (const { music, timing } of added) {
      const near = time >= timing.start - MUSIC_AHEAD && time < timing.end
      const track = near ? this.trackFor(music) : this.tracks.get(music.id)
      if (!track) continue
      const target = musicPosition(timing, music.duration, time)
      const { element } = track
      if (target === null) {
        element.pause()
        continue
      }
      element.volume = Math.min(1, musicGain(timing, time))
      if (element.paused) {
        element.currentTime = target
        element.play().catch(() => element.pause())
      } else if (Math.abs(element.currentTime - target) > RESYNC) element.currentTime = target
    }
    // Os players dos trechos longe do ponto são desfeitos.
    this.releaseTracks((id) => {
      const timing = added.find(({ music }) => music.id === id)?.timing
      return !timing || time < timing.start - MUSIC_KEEP || time > timing.end + MUSIC_KEEP
    })
  }

  /** O player de um áudio adicionado, criado na primeira vez. */
  private trackFor(music: VideoMusic) {
    const known = this.tracks.get(music.id)
    if (known && known.file === music.file) return known
    if (known) this.releaseTracks((id) => id === music.id)
    const element = new Audio()
    element.preload = 'auto'
    const url = URL.createObjectURL(music.file)
    element.src = url
    const track = { element, file: music.file, url }
    this.tracks.set(music.id, track)
    return track
  }

  /** Desfaz os players dos áudios escolhidos. */
  private releaseTracks(which: (id: number, file: Blob) => boolean) {
    for (const [id, { element, file, url }] of this.tracks) {
      if (!which(id, file)) continue
      element.pause()
      element.removeAttribute('src')
      element.load()
      URL.revokeObjectURL(url)
      this.tracks.delete(id)
    }
  }

  /** O bip precisa de um gesto da pessoa para tocar: é preparado ao apertar o play. */
  private prepareBeep() {
    const { sound, clips } = this.input
    if (this.beep || !clips.some((clip) => clip.hasAudio) || !sound.beep || sound.silences.length === 0 || typeof AudioContext === 'undefined') return
    try {
      const context = new AudioContext()
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.frequency.value = BEEP.frequency
      gain.gain.value = 0
      oscillator.connect(gain).connect(context.destination)
      oscillator.start()
      this.beep = { context, gain }
    } catch (error) {
      if (import.meta.env.DEV) console.error(error) // sem som da página, a prévia fica sem o bip
    }
  }

  private setBeep(on: boolean) {
    const beep = this.beep
    if (!beep) return
    const level = on && this.playing ? BEEP.level : 0
    if (beep.gain.gain.value !== level) beep.gain.gain.setTargetAtTime(level, beep.context.currentTime, 0.005)
  }
}
