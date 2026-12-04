/**
 * O que cada modo do Comprimir vídeo pede ao Worker (medidas, taxa, quadros por segundo) e o que a tela mostra antes
 * (tamanho estimado, limite, se cabe). Funções puras, sem React: as regras ficam em `core/video` (compress,
 * resize, sizing); aqui só se escolhe qual delas vale em cada modo.
 */
import { SIZE_DESTINATIONS } from '../../../app/destinations'
import type { Dimensions } from '../../../core/image/resize'
import {
  advancedProblem,
  compressedSize,
  compressedVideoBitrate,
  estimateCompressedBytes,
  planForTarget,
  type AdvancedChoice,
  type CompressionLevel,
  type SizeEstimate,
  type SizeTarget,
} from '../../../core/video/compress'
import type { VideoFormat } from '../../../core/video/formats'
import { defaultResolution, resizedSize, resizedVideoBitrate, resolutionChoices, resolutionSuffix, type Resolution } from '../../../core/video/resize'
import { fitShortSide } from '../../../core/video/sizing'
import { ADVANCED_SUFFIX, COMPRESS_SUFFIX, parseMegabytes, type CompressMode, type SizeChoice } from './settings'

/** O vídeo aberto, como o Worker o descreveu ao abrir. */
export interface CompressSource {
  width: number
  height: number
  /** Em segundos. */
  duration: number
  originalBytes: number
  audioBitrate: number | null
  codec: string
  format: VideoFormat
  /** O codificador respeita a taxa pedida: só então um tamanho estimado é prometido fora dos modos de comprimir. */
  controlsSize: boolean
}

/** As escolhas da pessoa, de todos os modos: trocar de modo não apaga o que foi escolhido nos outros. */
export interface CompressChoices {
  mode: CompressMode
  level: CompressionLevel
  size: SizeChoice
  /** Tamanho escrito em "Outro tamanho", em MB. */
  megabytes: string
  /** Resolução escolhida; vale se for menor que a do vídeo, senão a maior possível. */
  resolution?: Resolution
  advanced: AdvancedChoice
}

export interface CompressionPlan {
  size: Dimensions
  /** Taxa do vídeo, em bits por segundo. */
  bitrate: number
  /** Quadros por segundo do resultado; sem ele, os do original. */
  frameRate?: number
  /** Tamanho estimado; só quando o codificador respeita a taxa (senão, prometer um tamanho enganaria). */
  estimate?: SizeEstimate
  /** Limite de tamanho (destino ou tamanho escrito). */
  target?: SizeTarget
  /** A resolução do modo Resolução. */
  resolution?: Resolution
  /** "-comprimido", "-720p" ou "-fps". */
  suffix: string
  /** Se o resultado não ficar menor, entrega-se o original (Nível e Até X MB, como no Comprimir de antes). */
  keepSmaller: boolean
  /** Por que não dá para começar, quando não dá (a tela explica onde for preciso). */
  blocked?: 'too-long' | 'invalid-size' | 'no-change' | 'low-resolution'
}

const sourceSize = ({ width, height }: CompressSource): Dimensions => ({ width, height })
const sourceBytes = ({ duration, originalBytes, audioBitrate }: CompressSource) => ({ duration, originalBytes, audioBitrate })
const original = (source: CompressSource) => ({ original: sourceSize(source), ...sourceBytes(source), codec: source.codec })

/** O limite do modo "Até X MB"; `null` com um tamanho escrito que não vale. */
export function sizeTarget({ size, megabytes }: Pick<CompressChoices, 'size' | 'megabytes'>): SizeTarget | null {
  if (size !== 'custom') return SIZE_DESTINATIONS[size]
  const bytes = parseMegabytes(megabytes)
  return bytes === null ? null : { maxBytes: bytes, maxShortSide: null }
}

/** A resolução que vale: a escolhida, se for menor que a do vídeo; senão, a maior possível. */
export function chosenResolution(source: Dimensions, picked: Resolution | undefined): Resolution | undefined {
  const choices = resolutionChoices(source)
  return choices.some((choice) => choice.resolution === picked && choice.available) ? picked : defaultResolution(choices)
}

export function compressionPlan(source: CompressSource, choices: CompressChoices): CompressionPlan {
  const { format } = source
  switch (choices.mode) {
    case 'level': {
      const size = compressedSize(sourceSize(source), choices.level)
      const bitrate = compressedVideoBitrate(size, choices.level, format)
      return { size, bitrate, estimate: estimateCompressedBytes(sourceBytes(source), bitrate), suffix: COMPRESS_SUFFIX, keepSmaller: true }
    }
    case 'size': {
      const target = sizeTarget(choices)
      // Tamanho escrito que não vale: o plano do nível só ocupa o lugar, com o botão desligado.
      if (!target) return { ...compressionPlan(source, { ...choices, mode: 'level' }), blocked: 'invalid-size' }
      const { size, bitrate, fits } = planForTarget({ ...sourceBytes(source), size: sourceSize(source), codec: source.codec }, target, format)
      return { size, bitrate, estimate: estimateCompressedBytes(sourceBytes(source), bitrate), target, suffix: COMPRESS_SUFFIX, keepSmaller: true, ...(!fits && { blocked: 'too-long' as const }) }
    }
    case 'resolution': {
      const resolution = chosenResolution(sourceSize(source), choices.resolution)
      // Vídeo menor que 360p: nada a diminuir; as medidas dele só ocupam o lugar.
      if (!resolution) return { size: fitShortSide(sourceSize(source), null), bitrate: 0, suffix: '', keepSmaller: false, blocked: 'low-resolution' }
      const size = resizedSize(sourceSize(source), resolution)
      const bitrate = resizedVideoBitrate(original(source), size, format)
      const estimate = source.controlsSize ? estimateCompressedBytes(sourceBytes(source), bitrate) : undefined
      return { size, bitrate, ...(estimate && { estimate }), resolution, suffix: resolutionSuffix(resolution), keepSmaller: false }
    }
    case 'advanced': {
      const { advanced } = choices
      const size = fitShortSide(sourceSize(source), null)
      const bitrate = advanced.customBitrate ? advanced.bitrateKbps * 1000 : resizedVideoBitrate(original(source), size, format)
      const estimate = advanced.customBitrate && source.controlsSize ? estimateCompressedBytes(sourceBytes(source), bitrate) : undefined
      return {
        size,
        bitrate,
        ...(advanced.frameRate !== null && { frameRate: advanced.frameRate }),
        ...(estimate && { estimate }),
        suffix: ADVANCED_SUFFIX,
        keepSmaller: false,
        ...(advancedProblem(advanced) && { blocked: 'no-change' as const }),
      }
    }
  }
}
