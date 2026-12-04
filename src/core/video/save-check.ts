/**
 * Editar vídeo: por que este navegador não consegue gravar o projeto agora, em linguagem simples, a partir do que o
 * Worker disse do vídeo ao abri-lo. Puro: sem React nem DOM.
 */
import { codecLabel, type VideoFormat } from './formats'
import { hasSoundTrack, hearsOriginal, isUntouched, saveMode, videoSplitProblem, type RenderPlan, type VideoProject } from './project'
import { editedDuration, isFreeze, tidyPieces } from './timeline'
import { TIME_TOLERANCE, canTrimExactly } from './trim'

/** O que o navegador consegue fazer com o vídeo aberto (vem do `inspect` do Worker). */
export interface SaveCapabilities {
  format: VideoFormat
  codec: string
  hasAudio: boolean
  canTranscodeVideo: boolean
  /** Verdadeiro também sem som. */
  canTranscodeAudio: boolean
  canDecodeAudio: boolean
  /** Gera o som do formato do arquivo (AAC no MP4 e no MOV, Opus no WEBM). */
  canEncodeSound: boolean
}

const TRY = 'Tente no Chrome, no Edge ou no Safari.'
const MANY_PIECES = 'Para salvar mais de um pedaço'

/** Por que a imagem é refeita neste arquivo (a primeira razão que vale). */
function encodeReason({ look, pieces }: Pick<RenderPlan, 'look' | 'pieces'>): string {
  if (look && look.texts.length > 0) return 'Para salvar com texto'
  if (look?.color) return 'Com filtro ou ajustes'
  if (pieces.some((piece) => !isFreeze(piece) && piece.speed !== 1)) return 'Para mudar a velocidade'
  if (pieces.some((piece) => piece.reverse)) return 'Para tocar ao contrário'
  if (pieces.some(isFreeze)) return 'Para congelar um quadro'
  return MANY_PIECES
}

/** O som do arquivo não pode ser feito: falta gerar o som do formato ou ler o do vídeo. */
function soundProblem(reason: string, also: boolean, plan: RenderPlan, caps: SaveCapabilities): string {
  const what = caps.canEncodeSound ? 'ler o som deste vídeo' : 'gerar o som deste vídeo'
  // Tirar o som do vídeo resolve quando é só ele que atrapalha.
  const way = !plan.sound.music && hearsOriginal(plan.sound, caps.hasAudio) ? 'Tire o som do vídeo no grupo Áudio, ou tente no Chrome, no Edge ou no Safari.' : TRY
  return `${reason}, o som ${also ? 'também é' : 'é'} refeito, e este navegador não consegue ${what}. ${way}`
}

function planProblem(plan: RenderPlan, caps: SaveCapabilities, parts: number): string | null {
  const mode = saveMode(plan, caps.hasAudio)
  const codec = codecLabel(caps.codec)
  const hears = hearsOriginal(plan.sound, caps.hasAudio)
  const soundReady = !hasSoundTrack(plan.sound, caps.hasAudio) || (caps.canEncodeSound && (!hears || caps.canDecodeAudio))

  if (mode === 'encode' || mode === 'draw') {
    const reason = encodeReason(plan)
    if (!caps.canTranscodeVideo) {
      const way = reason === MANY_PIECES ? 'Aqui dá para tirar só o final do vídeo.' : TRY
      return `${reason}, o vídeo é refeito, e este navegador não consegue refazer vídeos ${codec}. ${way}`
    }
    // Desenhando num trecho só, o som do vídeo é copiado: não precisa ser gerado.
    return mode === 'draw' || soundReady ? null : soundProblem(reason, true, plan, caps)
  }

  // Um trecho só: copiado, mas a imagem é refeita quando o começo não cai num quadro-chave.
  const start = plan.pieces[0]?.start ?? 0
  if (start > TIME_TOLERANCE && !canTrimExactly(caps)) {
    return parts > 1
      ? `Para dividir em partes, o começo de cada uma pode precisar ser refeito, e este navegador não consegue refazer vídeos ${codec}. ${TRY}`
      : `Começar depois do início refaz o vídeo, e este navegador não consegue refazer vídeos ${codec}. Aqui dá para tirar só o final do vídeo.`
  }
  if (mode === 'copy-video' && !soundReady) return soundProblem(plan.sound.music ? 'Para pôr um som novo' : 'Para silenciar trechos', false, plan, caps)
  return null
}

/** O que impede exportar agora; `null` quando dá. `plans` são os de `renderPlans` para o mesmo projeto. */
export function saveBlocker(project: VideoProject, plans: readonly RenderPlan[], duration: number, caps: SaveCapabilities): string | null {
  if (isUntouched(project, duration, caps.hasAudio)) return 'Mude alguma coisa no vídeo antes de exportar.'
  const total = editedDuration(tidyPieces(project.cut.pieces, duration))
  const split = videoSplitProblem(project.split, total)
  if (split) return split
  const { music } = project.sound
  if (music && music.start >= total - TIME_TOLERANCE) return 'O som novo começaria depois do fim do vídeo. Diminua o "Começar em" no grupo Áudio.'
  for (const plan of plans) {
    const problem = planProblem(plan, caps, plans.length)
    if (problem) return problem
  }
  return null
}
