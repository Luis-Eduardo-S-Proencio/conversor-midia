import { ADJUSTMENTS, FILTERS, speedLabel } from '../../../core/video/effects'
import { saveMode, type ProjectChange, type RenderPlan, type VideoProject } from '../../../core/video/project'
import { formatTime } from '../../../core/video/time'
import { isFreeze, sharedSpeed, type Piece } from '../../../core/video/timeline'
import { Note } from '../shared/Note'

interface ExportSummaryProps {
  project: VideoProject
  /** Os pedaços como vão para o arquivo (os só divididos já juntos). */
  pieces: readonly Piece[]
  plans: readonly RenderPlan[]
  changes: readonly ProjectChange[]
  /** Duração do vídeo editado. */
  total: number
  hasAudio: boolean
  extraTracks: boolean
}

function Row({ term, children }: { term: string; children: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-fg-muted">{term}</dt>
      <dd className="text-right tabular-nums text-fg">{children}</dd>
    </div>
  )
}

/** Como o arquivo é gravado, numa frase. */
function howSaved(plans: readonly RenderPlan[], changes: readonly ProjectChange[], hasAudio: boolean): string {
  const modes = new Set(plans.map((plan) => saveMode(plan, hasAudio)))
  if (modes.has('encode') || modes.has('draw')) {
    if (changes.includes('text') || changes.includes('color')) return 'Com texto, filtro ou ajustes, o vídeo é refeito para eles entrarem nos quadros, o que pode demorar em vídeos longos.'
    if (changes.includes('speed')) return 'Em outra velocidade, o vídeo e o som são refeitos, o que pode demorar em vídeos longos. O som acompanha sem mudar o tom.'
    return 'O vídeo é refeito, o que pode demorar em vídeos longos. As emendas ficam no ponto exato.'
  }
  if (modes.has('copy-video')) return 'Só o som é refeito: a imagem é copiada sem refazer quando o começo permite, rápido e sem perder qualidade.'
  if (plans.length > 1) return 'Cada parte é copiada sem refazer quando o começo dela permite, rápido e sem perder qualidade.'
  if (changes.includes('mute')) return 'O som sai, e a imagem é copiada sem refazer, rápido e sem perder qualidade.'
  return 'Sobrou um trecho só: quando dá, ele é copiado sem refazer, rápido e sem perder qualidade.'
}

/** O resumo do vídeo editado e como ele será salvo, nas opções da exportação. */
export function ExportSummary({ project, pieces, plans, changes, total, hasAudio, extraTracks }: ExportSummaryProps) {
  const { color, sound } = project
  const filter = color.filter !== 'original' && color.intensity > 0 ? FILTERS.find((item) => item.id === color.filter) : undefined
  const adjustments = ADJUSTMENTS.filter(({ id }) => color.adjust[id] !== 0).map(({ name }) => name)
  const speed = sharedSpeed(pieces)
  // Só os textos que aparecem em alguma parte que fica.
  const texts = new Set(plans.flatMap((plan) => plan.look?.texts.map((text) => text.id) ?? [])).size
  const soundText = sound.music
    ? `${sound.music.name} (${sound.music.replace || !hasAudio || !sound.keep ? 'no lugar do som do vídeo' : 'misturado'})`
    : !hasAudio
      ? 'Sem som'
      : !sound.keep
        ? 'Tirado'
        : sound.silences.length > 0
          ? `Mudo em ${sound.silences.length === 1 ? '1 trecho' : `${sound.silences.length} trechos`}${sound.beep ? ', com bip' : ''}`
          : 'Original'
  return (
    <div className="grid gap-5">
      <dl className="grid gap-2 text-sm">
        <Row term="Vídeo final">{formatTime(total)}</Row>
        <Row term="Pedaços">{String(pieces.length)}</Row>
        {plans.length > 1 && <Row term="Partes">{`${plans.length} partes, num ZIP`}</Row>}
        {pieces.some((piece) => piece.reverse) && <Row term="Ao contrário">{pieces.every((piece) => piece.reverse || isFreeze(piece)) ? 'O vídeo todo' : 'Em parte'}</Row>}
        {pieces.some(isFreeze) && <Row term="Quadros parados">{String(pieces.filter(isFreeze).length)}</Row>}
        {changes.includes('speed') && <Row term="Velocidade">{speed === null ? 'Varia por pedaço' : speedLabel(speed)}</Row>}
        {texts > 0 && <Row term="Textos">{String(texts)}</Row>}
        {filter && <Row term="Filtro">{color.intensity < 100 ? `${filter.name} (${color.intensity}%)` : filter.name}</Row>}
        {adjustments.length > 0 && <Row term="Ajustes">{adjustments.join(', ')}</Row>}
        <Row term="Som">{soundText}</Row>
      </dl>
      <p className="text-xs text-fg-muted">{howSaved(plans, changes, hasAudio)}</p>
      {extraTracks && <Note>Este vídeo tem mais de uma faixa de vídeo ou de áudio: o resultado fica só com a principal de cada.</Note>}
    </div>
  )
}
