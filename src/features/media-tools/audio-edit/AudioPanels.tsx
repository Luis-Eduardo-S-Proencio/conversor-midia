import { Undo2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { Input } from '../../../components/ui/Input'
import { SegmentedControl } from '../../../components/ui/SegmentedControl'
import { Select } from '../../../components/ui/Select'
import { Slider } from '../../../components/ui/Slider'
import { Toggle } from '../../../components/ui/Toggle'
import { NEUTRAL_PROJECT, type AudioProject, type SplitEdit } from '../../../core/audio/edit'
import type { TimeRange } from '../../../core/audio/ranges'
import { formatTime } from '../../../core/video/time'
import { NumberInput } from '../../kit/OptionFields'
import { durationLabel } from '../common'
import { pausesLabel, signedDb } from './export-audio'

export interface AudioPanelProps {
  project: AudioProject
  /** Com `group`, mexer seguido no mesmo controle é um passo só de desfazer. */
  change: (changes: Partial<AudioProject>, group?: string) => void
}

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

interface CutsPanelProps extends AudioPanelProps {
  /** Nome do som à mostra. */
  name: string
  /** O que foi tirado dele. */
  cuts: readonly TimeRange[]
  onRestore: (range: TimeRange) => void
  /** Quantos sons estão abertos. */
  count: number
  splitProblem: string | null
}

export function CutsPanel({ project, change, name, cuts, onRestore, count, splitProblem }: CutsPanelProps) {
  const { split } = project
  const changeSplit = (changes: Partial<SplitEdit>) => change({ split: { ...split, ...changes } }, 'split')
  return (
    <div className="grid gap-5">
      <Section title="Remover partes">
        <Caption>Selecione um trecho na forma de onda pelas alças (com o mouse, também é possível arrastar) e escolha "Remover o trecho" ou "Manter apenas o trecho". É possível remover quantas partes quiser.</Caption>
        {cuts.length > 0 && (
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
        {splitProblem && <p className="text-sm text-danger">{splitProblem}</p>}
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
}

export function VolumePanel({ project, change, normalized }: VolumePanelProps) {
  const { volume } = project
  return (
    <div className="grid gap-5">
      <SegmentedControl label="Ajuste" options={VOLUME_MODES} value={volume.mode} onChange={(mode) => change({ volume: { ...volume, mode } })} />
      {volume.mode === 'manual' ? (
        <Slider label="Volume" min={-30} max={24} value={volume.gain} resetTo={0} formatValue={(value) => `${value > 0 ? '+' : ''}${value} dB (${Math.round(10 ** (value / 20) * 100)}%)`} onChange={(gain) => change({ volume: { ...volume, gain } }, 'gain')} />
      ) : (
        <div className="grid gap-1">
          <Caption>Analisa o áudio e ajusta o volume médio ao nível padrão de podcasts (−16 dB). Com vários áudios, cada um é analisado, e todos ficam com o mesmo volume.</Caption>
          <p className="text-sm text-fg-muted">{normalized === null ? 'Analisando o áudio…' : `Neste áudio: ${signedDb(normalized)}`}</p>
        </div>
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
  return (
    <div className="grid gap-5">
      <Slider label="Velocidade" min={0.25} max={4} step={0.05} value={speed.value} resetTo={1} formatValue={(value) => `${value.toLocaleString('pt-BR')}×`} onChange={(value) => change({ speed: { ...speed, value } }, 'speed')} />
      <Toggle label="Manter o tom" checked={speed.keepPitch} hint="Quando desativado, o áudio acelerado fica mais agudo e o desacelerado, mais grave." onChange={(keepPitch) => change({ speed: { ...speed, keepPitch } })} />
      <p className="text-sm text-fg-muted tabular-nums">Duração final: {durationLabel(duration)}</p>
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
            <p className="text-sm text-fg-muted">
              {pauses === null ? 'Procurando as pausas…' : pauses.count === 0 ? 'Nenhuma pausa encontrada neste áudio com esses ajustes. Aumente o limite de volume ou diminua a duração mínima.' : `Neste áudio: ${pausesLabel(pauses.count)}, ${durationLabel(pauses.removed)} a menos.`}
            </p>
          </>
        )}
        <Caption>Para aulas, podcasts e gravações de voz.</Caption>
      </Section>
    </div>
  )
}
