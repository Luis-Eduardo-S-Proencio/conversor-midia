/**
 * Editar vídeo: por que este navegador não consegue gravar o projeto agora, em linguagem simples, a partir do que o
 * Worker disse de cada vídeo ao abri-lo. Puro: sem React nem DOM.
 */
import type { VideoClip } from './clips'
import { codecLabel, type VideoFormat } from './formats'
import { changesFrame } from './frame'
import { clipsOf, hasSoundTrack, hearsOriginal, isUntouched, projectEdges, saveMode, videoSplitProblem, type RenderPlan, type VideoProject } from './project'
import { editedDuration, isFreeze, tidyPieces } from './timeline'
import { TIME_TOLERANCE, canTrimExactly } from './trim'

/** O que o navegador consegue fazer com um vídeo aberto (vem do `inspect` do Worker). */
export interface SaveCapabilities {
  format: VideoFormat
  codec: string
  /** Lê os quadros (basta para um vídeo que não é o primeiro: o arquivo sai no formato do primeiro). */
  canDecodeVideo: boolean
  /** Lê os quadros e gera vídeo no formato dele. */
  canTranscodeVideo: boolean
  /** Verdadeiro também sem som. */
  canTranscodeAudio: boolean
  canDecodeAudio: boolean
  /** Gera o som do formato do arquivo (AAC no MP4, no MOV e no MKV, Opus no WEBM). */
  canEncodeSound: boolean
}

const TRY = 'Use o Chrome, o Edge ou o Safari.'
const MANY_PIECES = 'Para salvar mais de um segmento'

/** Por que a imagem é refeita neste arquivo (a primeira razão que vale). */
function encodeReason({ look, frame, pieces }: Pick<RenderPlan, 'look' | 'frame' | 'pieces'>, clips: number): string {
  if (clips > 1) return 'Para unir vídeos'
  if (look && look.texts.length > 0) return 'Para incluir textos'
  if (look?.color) return 'Para aplicar filtro ou ajustes'
  if (look?.subtitles) return 'Para incluir legendas'
  if (look?.mark) return 'Para colocar a marca d’água'
  if (look?.images) return 'Para colocar imagens'
  if (look?.zooms) return 'Para aplicar zoom'
  if (changesFrame(frame)) return 'Para alterar o enquadramento'
  if (pieces.some((piece) => !isFreeze(piece) && piece.speed !== 1)) return 'Para alterar a velocidade'
  if (pieces.some((piece) => piece.reverse)) return 'Para reproduzir ao contrário'
  if (pieces.some(isFreeze)) return 'Para congelar um quadro'
  return MANY_PIECES
}

/** O som do arquivo não pode ser feito: falta gerar o som do formato ou ler o de um vídeo. */
function soundProblem(reason: string, also: boolean, plan: RenderPlan, encodes: boolean, hasAudio: boolean): string {
  const what = encodes ? 'ler o áudio deste vídeo' : 'gerar o áudio deste vídeo'
  // Tirar o som do vídeo resolve quando é só ele que atrapalha.
  const way = plan.sound.music.length === 0 && hearsOriginal(plan.sound, hasAudio, plan.duration) ? 'Remova o áudio do vídeo no grupo Áudio ou use o Chrome, o Edge ou o Safari.' : TRY
  return `${reason}, o áudio ${also ? 'também precisa' : 'precisa'} ser recodificado, e este navegador não consegue ${what}. ${way}`
}

function planProblem(project: VideoProject, plan: RenderPlan, capsOf: (clip: VideoClip) => SaveCapabilities, parts: number): string | null {
  const used = clipsOf(project, plan.pieces)
  const [lead] = used
  if (!lead) return null
  const caps = capsOf(lead)
  const hasAudio = used.some((clip) => clip.hasAudio)
  const mode = saveMode(plan, hasAudio)
  const codec = codecLabel(caps.codec)
  const hears = hearsOriginal(plan.sound, hasAudio, plan.duration)
  const readsSound = used.every((clip) => !clip.hasAudio || capsOf(clip).canDecodeAudio)
  const soundReady = !hasSoundTrack(plan.sound, hasAudio) || (caps.canEncodeSound && (!hears || readsSound))

  if (mode === 'encode' || mode === 'draw') {
    const reason = encodeReason(plan, used.length)
    if (!caps.canTranscodeVideo) {
      const way = reason === MANY_PIECES ? 'Neste navegador, é possível remover apenas o final do vídeo.' : TRY
      const which = used.length > 1 ? ` (o primeiro, ${lead.name}, é ${codec})` : ` ${codec}`
      return `${reason}, o vídeo precisa ser recodificado, e este navegador não processa vídeos${which}. ${way}`
    }
    const unreadable = used.find((clip) => !capsOf(clip).canDecodeVideo)
    if (unreadable) return `Este navegador não consegue ler a imagem de ${unreadable.name} (${codecLabel(capsOf(unreadable).codec)}). Remova esse vídeo no grupo Edição ou ${TRY.charAt(0).toLowerCase()}${TRY.slice(1)}`
    // Desenhando num trecho só, o som do vídeo é copiado: não precisa ser gerado.
    return mode === 'draw' || soundReady ? null : soundProblem(reason, true, plan, caps.canEncodeSound, hasAudio)
  }

  // Um trecho só: copiado, mas a imagem é refeita quando o começo não cai num quadro-chave.
  const start = (plan.pieces[0]?.start ?? 0) - (projectEdges(project)[project.clips.indexOf(lead)] ?? 0)
  if (start > TIME_TOLERANCE && !canTrimExactly(caps)) {
    return parts > 1
      ? `Para dividir em partes, o início de cada uma pode precisar ser recodificado, e este navegador não processa vídeos ${codec}. ${TRY}`
      : `Começar depois do início exige recodificar o vídeo, e este navegador não processa vídeos ${codec}. Neste navegador, é possível remover apenas o final do vídeo.`
  }
  if (mode === 'copy-video' && !soundReady) return soundProblem(plan.sound.music.length > 0 ? 'Para adicionar um novo áudio' : 'Para silenciar trechos', false, plan, caps.canEncodeSound, hasAudio)
  return null
}

/** O que impede exportar agora; `null` quando dá. `plans` são os de `renderPlans` para o mesmo projeto. */
export function saveBlocker(project: VideoProject, plans: readonly RenderPlan[], capsOf: (clip: VideoClip) => SaveCapabilities): string | null {
  const total = editedDuration(tidyPieces(project.cut.pieces, projectEdges(project)))
  // Os áudios ficam no lugar quando o vídeo é cortado: um deles pode ter ficado depois do fim (e não tocaria).
  const late = project.sound.music.find((music) => music.start >= total - TIME_TOLERANCE)
  if (late) return `O áudio ${late.name} começa depois do fim do vídeo. Mova ou remova esse áudio no grupo Áudio.`
  if (isUntouched(project)) return 'Faça alguma alteração no vídeo antes de exportar.'
  const split = videoSplitProblem(project.split, total)
  if (split) return split
  for (const plan of plans) {
    const problem = planProblem(project, plan, capsOf, plans.length)
    if (problem) return problem
  }
  return null
}
