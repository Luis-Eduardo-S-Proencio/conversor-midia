import { AudioLines, Undo2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import { DockOption } from '../../../components/ui/dock'
import { useDock } from '../../../components/ui/dock-context'
import { Field } from '../../../components/ui/Field'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import { NEUTRAL_PROJECT, type AudioProject, type SplitEdit } from '../../../core/audio/edit'
import type { TimeRange } from '../../../core/audio/ranges'
import { formatTime, parseTime } from '../../../core/video/time'
import { NumberInput } from '../../kit/OptionFields'
import { durationLabel } from '../common'
import { pausesLabel, shortLevelNote, signedDb } from './export-audio'

export interface AudioPanelProps {
  project: AudioProject
  /** Com `group`, mexer seguido no mesmo controle é um passo só de desfazer. */
  change: (changes: Partial<AudioProject>, group?: string) => void
}

/** O menor trecho que se marca, como nas alças da onda. */
const MIN_RANGE = 0.05

const seconds = (value: number, none = 'Não') => (value === 0 ? none : `${value.toLocaleString('pt-BR')} s`)
const rangeLabel = ({ start, end }: TimeRange) => `${formatTime(start)} a ${formatTime(end)}`

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-label text-fg">{title}</h3>
      {children}
    </section>
  )
}

const Caption = ({ children }: { children: ReactNode }) => <p className="text-caption font-normal text-fg-subtle">{children}</p>

/* Cortes */

const SPLIT_CHOICES: ReadonlyArray<{ value: SplitEdit['mode']; label: string }> = [
  { value: 'none', label: 'Não dividir' },
  { value: 'every', label: 'Por duração' },
  { value: 'points', label: 'Em tempos definidos' },
  { value: 'half', label: 'Ao meio' },
]

const TOGETHER = [
  { value: 'one', label: 'Em um único arquivo' },
  { value: 'each', label: 'Um arquivo para cada' },
] as const

/** Início e fim digitados ("1:05,30"): o corte exato, também sem arrastar (teclado, dedo grande, som longo). */
function RangeFields({ range, duration, disabled, onChange }: { range: TimeRange; duration: number; disabled: boolean; onChange: (range: TimeRange) => void }) {
  const [draft, setDraft] = useState<{ edge: 'start' | 'end'; text: string } | null>(null)
  const limits = { start: [0, range.end - MIN_RANGE], end: [range.start + MIN_RANGE, duration] } as const
  return (
    <div className="grid grid-cols-2 items-start gap-2">
      {(['start', 'end'] as const).map((edge) => {
        const text = draft?.edge === edge ? draft.text : formatTime(range[edge])
        const time = draft?.edge === edge ? parseTime(text) : range[edge]
        const [from, to] = limits[edge]
        // O texto tem centésimos; a duração, mais casas: "0:08,13" vale como o fim de um som de 8,126 s.
        const valid = time !== null && time >= from - 0.005 && time <= to + 0.005
        return (
          <Field key={edge} label={edge === 'start' ? 'Início' : 'Fim'} error={valid ? undefined : `Informe um tempo de ${formatTime(Math.max(0, from))} a ${formatTime(to)}.`}>
            {(control) => (
              <Input
                {...control}
                value={text}
                disabled={disabled}
                inputMode="text"
                autoComplete="off"
                className="tabular-nums"
                onChange={(event) => {
                  const next = event.currentTarget.value
                  const parsed = parseTime(next)
                  setDraft({ edge, text: next })
                  if (parsed !== null && parsed >= from - 0.005 && parsed <= to + 0.005) onChange({ ...range, [edge]: Math.min(to, Math.max(from, parsed)) })
                }}
                onBlur={() => setDraft(null)}
              />
            )}
          </Field>
        )
      })}
    </div>
  )
}

interface CutsPanelProps extends AudioPanelProps {
  /** O trecho marcado na onda, e a duração do som. */
  selection: TimeRange
  duration: number
  onSelection: (range: TimeRange) => void
  /** Vendo o original ou exportando: o trecho não muda. */
  locked: boolean
  /** Nome do som à mostra. */
  name: string
  /** O que foi tirado dele. */
  cuts: readonly TimeRange[]
  onRestore: (range: TimeRange) => void
  /** Quantos sons estão abertos. */
  count: number
  splitProblem: string | null
}

export function CutsPanel({ selection, duration, onSelection, locked, project, change, name, cuts, onRestore, count, splitProblem }: CutsPanelProps) {
  const { split } = project
  const changeSplit = (changes: Partial<SplitEdit>) => change({ split: { ...split, ...changes } }, 'split')
  return (
    <div className="grid gap-5">
      <Section title="Remover partes">
        <Caption>Selecione um trecho na forma de onda pelas alças (com o mouse, também é possível arrastar) ou informe o início e o fim, e escolha "Remover o trecho" ou "Manter apenas o trecho". É possível remover quantas partes quiser.</Caption>
        <DockOption label="Trecho">
          <RangeFields range={selection} duration={duration} disabled={locked} onChange={onSelection} />
        </DockOption>
        {cuts.length > 0 && (
          <DockOption label="Partes removidas">
            <ul aria-label={`Partes removidas de ${name}`} className="grid gap-2">
              {cuts.map((range) => (
                <li key={range.start} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3">
                  <span className="text-sm text-fg tabular-nums">{rangeLabel(range)}</span>
                  <Button variant="ghost" icon={Undo2} aria-label={`Restaurar ${rangeLabel(range)}`} onClick={() => onRestore(range)}>
                    Restaurar
                  </Button>
                </li>
              ))}
            </ul>
          </DockOption>
        )}
      </Section>

      {count > 1 && (
        <Section title="Juntar">
          <SegmentedControl label="Salvar os áudios" options={TOGETHER} value={project.together ? 'one' : 'each'} onChange={(value) => change({ together: value === 'one' })} />
          {project.together ? (
            <Slider label="Pausa entre os áudios" min={0} max={5} step={0.5} value={project.gap} resetTo={0} formatValue={(value) => seconds(value, 'Nenhuma')} hint="Os áudios são reproduzidos na ordem da faixa abaixo." onChange={(gap) => change({ gap }, 'gap')} />
          ) : (
            <Caption>Cada áudio gera um arquivo, com as mesmas alterações.</Caption>
          )}
        </Section>
      )}

      <Section title="Início e fim">
        <Slider label="Entrada gradual" min={0} max={5} step={0.5} value={project.fadeIn} resetTo={0} formatValue={(value) => seconds(value)} onChange={(fadeIn) => change({ fadeIn }, 'fadeIn')} />
        <Slider label="Saída gradual" min={0} max={5} step={0.5} value={project.fadeOut} resetTo={0} formatValue={(value) => seconds(value)} onChange={(fadeOut) => change({ fadeOut }, 'fadeOut')} />
      </Section>

      <Section title="Dividir">
        <Field label="Dividir em partes" hint={!project.together && count > 1 && split.mode !== 'none' ? 'Cada arquivo é dividido.' : undefined}>
          {(control) => <Select {...control} options={SPLIT_CHOICES} value={split.mode} onChange={(mode) => changeSplit({ mode: mode as SplitEdit['mode'] })} />}
        </Field>
        {split.mode === 'every' && <NumberInput label="Duração de cada parte" value={split.every} min={1} max={7200} unit="s" disabled={false} onChange={(every) => changeSplit({ every })} />}
        {split.mode === 'points' && (
          <Field label="Tempos de corte" hint="Separados por espaço, contados no áudio já editado.">
            {(control) => <Input {...control} value={split.points} placeholder="1:30 3:00 4:45" autoComplete="off" onChange={(event) => changeSplit({ points: event.currentTarget.value })} />}
          </Field>
        )}
        {splitProblem && <p data-dock-keep="" className="text-sm text-danger">{splitProblem}</p>}
      </Section>
    </div>
  )
}

/* Volume */

const VOLUME_MODES = [
  { value: 'manual', label: 'Manual' },
  { value: 'normalize', label: 'Nivelar' },
] as const

interface VolumePanelProps extends AudioPanelProps {
  /** Quanto o nivelar muda o som à mostra; `null` enquanto ele é medido. */
  normalized: number | null
  /** Quantos dB faltam para o nível padrão, quando o aumento máximo não basta. */
  missing: number
}

export function VolumePanel({ project, change, normalized, missing }: VolumePanelProps) {
  const { volume } = project
  return (
    <div className="grid gap-5">
      <SegmentedControl label="Ajuste" options={VOLUME_MODES} value={volume.mode} onChange={(mode) => change({ volume: { ...volume, mode } })} />
      {volume.mode === 'manual' ? (
        <Slider label="Volume" min={-30} max={24} value={volume.gain} resetTo={0} formatValue={(value) => `${value > 0 ? '+' : ''}${value} dB (${Math.round(10 ** (value / 20) * 100)}%)`} onChange={(gain) => change({ volume: { ...volume, gain } }, 'gain')} />
      ) : (
        <DockOption label="Análise" icon={AudioLines} autoOpen>
          <div className="grid gap-1">
            <Caption>Analisa o áudio e ajusta o volume médio ao nível padrão de podcasts (−16 dB). Com vários áudios, cada um é analisado, e todos ficam com o mesmo volume.</Caption>
            <p className="text-sm text-fg-muted">{normalized === null ? 'Analisando o áudio…' : `Neste áudio: ${signedDb(normalized)}`}</p>
            {normalized !== null && missing > 0 && <Caption>{shortLevelNote(missing)}</Caption>}
          </div>
        </DockOption>
      )}
      <Caption>Os picos são limitados suavemente, para evitar distorção no áudio amplificado.</Caption>
    </div>
  )
}

/* Velocidade */

interface SpeedPanelProps extends AudioPanelProps {
  /** Duração do resultado. */
  duration: number
}

export function SpeedPanel({ project, change, duration }: SpeedPanelProps) {
  const { speed } = project
  const dock = useDock() !== null
  const length = <p className="text-sm text-fg-muted tabular-nums">Duração final: {durationLabel(duration)}</p>
  return (
    <div className="grid gap-5">
      <DockOption label="Velocidade">
        <Slider label="Velocidade" min={0.25} max={4} step={0.05} value={speed.value} resetTo={1} formatValue={(value) => `${value.toLocaleString('pt-BR')}×`} onChange={(value) => change({ speed: { ...speed, value } }, 'speed')} />
        {dock && length}
      </DockOption>
      <Toggle label="Manter o tom" checked={speed.keepPitch} hint="Quando desativado, o áudio acelerado fica mais agudo e o desacelerado, mais grave." onChange={(keepPitch) => change({ speed: { ...speed, keepPitch } })} />
      {!dock && length}
    </div>
  )
}

/* Limpeza */

interface CleanPanelProps extends AudioPanelProps {
  /** Pausas achadas no som à mostra; `null` enquanto ele é medido. */
  pauses: { count: number; removed: number } | null
}

export function CleanPanel({ project, change, pauses }: CleanPanelProps) {
  const { denoise, silence } = project
  return (
    <div className="grid gap-5">
      <Section title="Ruído">
        <Toggle label="Reduzir ruído" checked={denoise.on} onChange={(on) => change({ denoise: { ...denoise, on } })} />
        {denoise.on && <Slider label="Intensidade" min={10} max={100} value={denoise.strength} resetTo={NEUTRAL_PROJECT.denoise.strength} formatValue={(value) => `${value}%`} hint="Intensidade muito alta pode deixar a voz metálica." onChange={(strength) => change({ denoise: { ...denoise, strength } }, 'denoise')} />}
        <Caption>Reduz chiados, ruído de ventilador e zumbidos constantes, por cálculo (sem IA). O ruído é identificado nos momentos mais silenciosos da gravação; vozes ao fundo, latidos e trânsito não são removidos.</Caption>
      </Section>
      <Section title="Silêncio">
        <Toggle label="Remover pausas longas" checked={silence.on} onChange={(on) => change({ silence: { ...silence, on } })} />
        {silence.on && (
          <>
            <Slider label="Silêncio abaixo de" min={-70} max={-20} value={silence.threshold} resetTo={NEUTRAL_PROJECT.silence.threshold} formatValue={(value) => `${value} dB`} hint="Valores próximos de −20 removem também sons baixos." onChange={(threshold) => change({ silence: { ...silence, threshold } }, 'threshold')} />
            <Slider label="Pausas a partir de" min={0.2} max={5} step={0.1} value={silence.minimum} resetTo={NEUTRAL_PROJECT.silence.minimum} formatValue={(value) => `${value.toLocaleString('pt-BR')} s`} onChange={(minimum) => change({ silence: { ...silence, minimum } }, 'minimum')} />
            <Slider label="Manter em cada pausa" min={0} max={1} step={0.05} value={silence.pause} resetTo={NEUTRAL_PROJECT.silence.pause} formatValue={(value) => `${value.toLocaleString('pt-BR')} s`} onChange={(pause) => change({ silence: { ...silence, pause } }, 'pause')} />
            <DockOption label="Pausas encontradas" icon={AudioLines}>
              <p className="text-sm text-fg-muted">
                {pauses === null ? 'Procurando as pausas…' : pauses.count === 0 ? 'Nenhuma pausa encontrada neste áudio com esses ajustes. Aumente o limite de volume ou diminua a duração mínima.' : `Neste áudio: ${pausesLabel(pauses.count)}, ${durationLabel(pauses.removed)} a menos.`}
              </p>
            </DockOption>
          </>
        )}
        <Caption>Para aulas, podcasts e gravações de voz.</Caption>
      </Section>
    </div>
  )
}
