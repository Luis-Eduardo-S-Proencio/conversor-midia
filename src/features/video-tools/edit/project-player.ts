/**
 * Prévia do Editar vídeo: toca o vídeo como ele vai ficar, sem processar nada. O player principal toca o original,
 * pulando as partes excluídas e na velocidade de cada pedaço (o navegador mantém o tom do som); um segundo player
 * toca os pedaços ao contrário, a partir de uma cópia leve já invertida (feita no Worker; enquanto ela não fica
 * pronta, o principal mostra os quadros de trás para a frente, sem som); o quadro parado fica na tela pelo tempo
 * dele. O som segue o projeto: mudo sem o som do vídeo e nos trechos silenciados (ou com o bip), e o som novo
 * toca junto, no lugar certo, com o volume e o fim baixando.
 */
import type { VideoSound } from '../../../core/video/project'
import { editedDuration, editedTimeAt, isFreeze, pieceLength, pieceOffsets, sourceAt, sourceTimeAt, type Piece } from '../../../core/video/timeline'

/** Cópia invertida de um trecho do original: o tempo `t` dela mostra o instante `end − t` do original. */
export interface ReverseProxy {
  start: number
  end: number
  url: string
}

export interface PlaybackInput {
  pieces: readonly Piece[]
  sound: VideoSound
  hasAudio: boolean
  /** Toca o original, inteiro e sem nenhuma mudança. */
  original: boolean
  /** Duração do original. */
  duration: number
  proxies: readonly ReverseProxy[]
}

/** Qual player está à vista: o principal ou o da cópia invertida. */
export type PlayerView = 'main' | 'reversed'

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
/** Som novo mais longe que isso do ponto certo volta para o lugar. */
const RESYNC = 0.3
/** O bip dos trechos silenciados, como no arquivo. */
const BEEP = { frequency: 1000, level: 0.25 }
/** Quanto antes do fim o som novo baixa até o silêncio. */
const FADE_SECONDS = 2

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
  private main: HTMLVideoElement | null = null
  private reversed: HTMLVideoElement | null = null
  private music: HTMLAudioElement | null = null
  private input: PlaybackInput
  private readonly listener: Listener
  private time = 0
  private playing = false
  private segment: Segment | null = null
  private frame = 0
  private beep: { context: AudioContext; gain: GainNode } | null = null
  private view: PlayerView = 'main'

  constructor(input: PlaybackInput, listener: Listener) {
    this.input = input
    this.listener = listener
  }

  readonly attachMain = (element: HTMLVideoElement | null) => {
    this.main = element
  }

  readonly attachReversed = (element: HTMLVideoElement | null) => {
    this.reversed = element
  }

  readonly attachMusic = (element: HTMLAudioElement | null) => {
    this.music = element
  }

  /** Duração do que toca agora: o vídeo editado (ou o original, comparando). */
  private total(input = this.input) {
    return input.original ? input.duration : editedDuration(input.pieces)
  }

  /** O projeto mudou: parado, o player já mostra o quadro do ponto da linha, como ficou. */
  setInput(input: PlaybackInput) {
    const previous = this.input
    this.input = input
    const changed = input.pieces !== previous.pieces || input.original !== previous.original || input.proxies !== previous.proxies
    if (!changed) return
    if (this.playing) this.pause()
    // Comparando com o original, o ponto continua no mesmo quadro: o tempo passa a ser o do original (e volta).
    if (input.original !== previous.original) this.time = input.original ? sourceTimeAt(previous.pieces, this.time).time : editedTimeAt(input.pieces, this.time)
    this.time = Math.min(this.time, this.total())
    this.listener.time(this.time)
    this.display(this.time)
  }

  private show(view: PlayerView) {
    if (view === this.view) return
    this.view = view
    this.listener.view(view)
  }

  /** Mostra, parado, o quadro de um ponto (do vídeo editado; do original, comparando). */
  private display(time: number) {
    const { main, reversed } = this
    if (!main) return
    const { pieces, original, proxies } = this.input
    if (original) {
      this.show('main')
      seekTo(main, time)
      return
    }
    const { index, time: source } = sourceTimeAt(pieces, time)
    const piece = pieces[index]
    const ready = piece?.reverse ? proxyFor(proxies, piece) : undefined
    if (ready && reversed) {
      setSource(reversed, ready.url)
      seekTo(reversed, ready.end - source)
    }
    this.show(ready && reversed ? 'reversed' : 'main')
    seekTo(main, source)
  }

  readonly seek = (time: number) => {
    if (this.playing) this.pause()
    this.time = Math.min(this.total(), Math.max(0, time))
    this.listener.time(this.time)
    this.display(this.time)
  }

  readonly play = () => {
    if (this.playing || !this.main) return
    const total = this.total()
    const from = this.time >= total - SEAM_MARGIN ? 0 : this.time
    this.prepareBeep()
    this.playing = true
    this.listener.playing(true)
    this.time = from
    this.listener.time(from)
    this.enter(from)
    this.frame = requestAnimationFrame(this.tick)
  }

  readonly pause = () => {
    cancelAnimationFrame(this.frame)
    const wasPlaying = this.playing
    this.playing = false
    this.segment = null
    this.main?.pause()
    this.reversed?.pause()
    this.music?.pause()
    this.setBeep(false)
    if (wasPlaying) this.listener.playing(false)
  }

  dispose() {
    this.pause()
    void this.beep?.context.close()
    this.beep = null
  }

  private stopOnRefusal = () => {
    // O navegador recusou tocar (ex.: interrompido por outra mídia): volta ao estado parado.
    if (this.playing) this.pause()
  }

  /** Começa a tocar o pedaço do ponto `time` do vídeo editado. */
  private enter(time: number) {
    const { main, reversed } = this
    if (!main) return
    const { pieces, original, proxies } = this.input
    const now = performance.now()
    if (original) {
      reversed?.pause()
      this.show('main')
      main.playbackRate = 1
      seekTo(main, time)
      main.play().catch(this.stopOnRefusal)
      this.segment = { index: 0, driver: 'main', startedAt: now, from: time }
      return
    }
    const { index, time: source } = sourceTimeAt(pieces, time)
    const piece = pieces[index]
    if (!piece) return
    const ready = piece.reverse ? proxyFor(proxies, piece) : undefined
    if (isFreeze(piece) || (piece.reverse && !ready) || (ready && !reversed)) {
      main.pause()
      reversed?.pause()
      this.show('main')
      seekTo(main, source)
      this.segment = { index, driver: 'clock', startedAt: now, from: time }
    } else if (ready && reversed) {
      main.pause()
      this.show('reversed')
      setSource(reversed, ready.url)
      reversed.playbackRate = piece.speed
      seekTo(reversed, ready.end - source)
      reversed.play().catch(this.stopOnRefusal)
      this.segment = { index, driver: 'proxy', startedAt: now, from: time }
    } else {
      reversed?.pause()
      this.show('main')
      main.playbackRate = piece.speed
      if (Math.abs(main.currentTime - source) > 0.05) main.currentTime = source
      main.play().catch(this.stopOnRefusal)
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
    const { main, reversed, segment } = this
    if (!main || !segment) return
    const { pieces, original, duration, proxies } = this.input
    let time: number
    if (original) {
      time = main.currentTime
      if (main.ended || time >= duration - 0.01) return this.finish(duration)
    } else {
      const piece = pieces[segment.index]
      if (!piece) return this.finish(this.total())
      const offset = pieceOffsets(pieces)[segment.index] ?? 0
      const length = pieceLength(piece)
      const ready = proxyFor(proxies, piece)
      if (segment.driver === 'main') time = offset + Math.max(0, main.currentTime - piece.start) / piece.speed
      else if (segment.driver === 'proxy' && reversed && ready) time = offset + Math.max(0, reversed.currentTime - (ready.end - piece.end)) / piece.speed
      else {
        time = segment.from + (performance.now() - segment.startedAt) / 1000
        // Ao contrário, sem a cópia pronta: o player principal mostra os quadros de trás para a frente.
        if (piece.reverse && !main.seeking) seekTo(main, sourceAt(piece, time - offset))
      }
      const margin = segment.driver === 'clock' ? 0 : SEAM_MARGIN * Math.max(1, piece.speed)
      if (time >= offset + length - margin) {
        if (segment.index + 1 >= pieces.length) return this.finish(this.total())
        time = offset + length
        this.enter(time)
      }
    }
    this.time = time
    this.listener.time(time)
    this.syncSound(time)
    this.frame = requestAnimationFrame(this.tick)
  }

  /** O som do ponto: mudo ou não, o bip e o som novo no lugar e no volume certos. */
  private syncSound(time: number) {
    const { main, reversed, music, segment } = this
    const { pieces, sound, hasAudio, original } = this.input
    if (original) {
      if (main) {
        main.muted = false
        main.volume = 1
      }
      music?.pause()
      this.setBeep(false)
      return
    }
    const { index, time: source } = sourceTimeAt(pieces, time)
    const piece = pieces[index]
    const silenced = sound.silences.some((range) => source >= range.start && source < range.end)
    const ownSound = hasAudio && sound.keep && !sound.music?.replace && piece !== undefined && !isFreeze(piece)
    const mix = sound.music && !sound.music.replace ? Math.min(1, sound.music.originalVolume / 100) : 1
    if (main) {
      main.muted = !(ownSound && !silenced && segment?.driver === 'main')
      main.volume = mix
    }
    if (reversed) {
      reversed.muted = !(ownSound && !silenced && segment?.driver === 'proxy')
      reversed.volume = mix
    }
    this.setBeep(ownSound && silenced && sound.beep)

    const added = sound.music
    if (!music || !added) return
    const local = time - added.start
    const target = local < 0 ? null : added.loop && added.duration > 0.05 ? local % added.duration : local < added.duration ? local : null
    if (target === null) {
      music.pause()
      return
    }
    const left = this.total() - time
    music.volume = Math.min(1, added.volume / 100) * (added.fadeOut && left < FADE_SECONDS ? Math.max(0, left / FADE_SECONDS) : 1)
    if (music.paused) {
      music.currentTime = target
      music.play().catch(() => music.pause())
    } else if (Math.abs(music.currentTime - target) > RESYNC) music.currentTime = target
  }

  /** O bip precisa de um gesto da pessoa para tocar: é preparado ao apertar o play. */
  private prepareBeep() {
    const { sound, hasAudio } = this.input
    if (this.beep || !hasAudio || !sound.beep || sound.silences.length === 0 || typeof AudioContext === 'undefined') return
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
