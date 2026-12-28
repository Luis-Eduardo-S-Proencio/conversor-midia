import { Info, SlidersHorizontal, Type } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ColorField } from '../components/ui/ColorField'
import { Field } from '../components/ui/Field'
import { Input } from '../components/ui/Input'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Slider } from '../components/ui/Slider'
import { abortError } from '../core/user-error'
import { EditorShell } from '../features/editor/EditorShell'
import { useSessionOptions, type OptionChecks } from '../features/editor/session-options'
import { useEditHistory } from '../features/editor/useEditHistory'
import { useExport } from '../features/editor/useExport'
import type { RunResult } from '../features/kit/types'
import type { RunTask } from '../features/kit/useRun'

/* Vitrine do casco dos editores (/_design/editor): um cartão de mentira, sem arquivo nenhum. */

interface Card {
  color: string
  radius: number
  text: string
  x: number
  y: number
}

interface DemoOptions {
  format: 'svg' | 'txt'
}

// Cores e medidas do desenho de exemplo, não da interface.
const START: Card = { color: '#3e63dd', radius: 24, text: 'Exemplo', x: 160, y: 100 }
const SIZE = { width: 320, height: 200 }
const FORMATS = [
  { value: 'svg', label: 'SVG' },
  { value: 'txt', label: 'Texto' },
] as const
const CHECKS: OptionChecks<DemoOptions> = { format: (value) => value === 'svg' || value === 'txt' }

const STEPS = 10
const STEP_MS = 80
/** Com `?lento`: dá tempo de ver (e testar) o progresso e o cancelamento. */
const SLOW_STEP_MS = 3000

/** Espera que para na hora ao cancelar. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer)
      reject(abortError())
    })
  })
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function toSvg({ color, radius, text, x, y }: Card): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE.width} ${SIZE.height}" width="${SIZE.width}" height="${SIZE.height}"><rect width="${SIZE.width}" height="${SIZE.height}" rx="${radius}" fill="${color}"/><text x="${x}" y="${y}" font-family="sans-serif" font-size="32" text-anchor="middle" dominant-baseline="central" fill="#ffffff">${escape(text)}</text></svg>`
}

async function exportCard(card: Card, { format }: DemoOptions, stepMs: number, { signal, onProgress }: RunTask): Promise<RunResult> {
  for (let step = 1; step <= STEPS; step++) {
    await pause(stepMs, signal)
    onProgress(step / STEPS)
  }
  if (format === 'txt') return { files: [{ name: 'cartao.txt', blob: new Blob([card.text], { type: 'text/plain' }) }], text: card.text }
  return { files: [{ name: 'cartao.svg', blob: new Blob([toSvg(card)], { type: 'image/svg+xml' }) }] }
}

function CardPreview({ card }: { card: Card }) {
  return (
    <svg viewBox={`0 0 ${SIZE.width} ${SIZE.height}`} role="img" aria-label={`Cartão: ${card.text || 'sem texto'}`} className="size-full">
      <rect width={SIZE.width} height={SIZE.height} rx={card.radius} fill={card.color} />
      <text x={card.x} y={card.y} fontSize={32} textAnchor="middle" dominantBaseline="central" fill="#ffffff">
        {card.text}
      </text>
    </svg>
  )
}

export function EditorDemoPage() {
  const [card, setCard] = useState(START)
  const history = useEditHistory(card, setCard)
  const [original, setOriginal] = useState(false)
  const [options, setOptions] = useSessionOptions<DemoOptions>('vitrine', { format: 'svg' }, CHECKS)
  // A edição e as opções juntas: mudou uma delas, o resultado pronto deixa de valer.
  const [stamp, setStamp] = useState({ card, options })
  if (stamp.card !== card || stamp.options !== options) setStamp({ card, options })
  const stepMs = useSearchParams()[0].has('lento') ? SLOW_STEP_MS : STEP_MS
  const run = useCallback((task: RunTask) => exportCard(card, options, stepMs, task), [card, options, stepMs])
  const exporter = useExport({ stamp, run, busyLabel: 'Exportando', doneLabel: 'Cartão pronto' })
  const set = (changes: Partial<Card>, group?: string) => history.change((present) => ({ ...present, ...changes }), group)

  return (
    <>
      <meta name="robots" content="noindex" />
      <EditorShell
        title="Editor de exemplo"
        fileName="cartao.svg"
        backTo="/_design"
        history={history}
        original={{ active: original, onChange: setOriginal }}
        preview={<CardPreview card={original ? START : card} />}
        footer={<p className="px-4 py-3 text-center text-caption font-normal text-fg-subtle">Aqui fica a linha do tempo ou as miniaturas.</p>}
        onDelete={card.text ? () => set({ text: '' }) : undefined}
        onNudge={(dx, dy) => history.change((present) => ({ ...present, x: present.x + dx, y: present.y + dy }), 'setas')}
        panels={[
          {
            id: 'ajustes',
            title: 'Ajustes',
            icon: SlidersHorizontal,
            content: (
              <div className="grid gap-5">
                <Slider label="Cantos" min={0} max={100} value={card.radius} onChange={(radius) => set({ radius }, 'cantos')} formatValue={(value) => `${value} px`} />
                <ColorField label="Cor" value={card.color} onChange={(color) => set({ color }, 'cor')} />
              </div>
            ),
          },
          {
            id: 'texto',
            title: 'Texto',
            icon: Type,
            content: <Field label="Texto do cartão">{(control) => <Input {...control} value={card.text} maxLength={20} autoComplete="off" onChange={(event) => set({ text: event.currentTarget.value }, 'texto')} />}</Field>,
          },
          {
            id: 'ajuda',
            title: 'Sobre o casco',
            icon: Info,
            content: <p className="text-secondary text-fg-muted">Cada grupo do editor é um painel: no computador, ao lado da prévia; no celular, na barra de baixo, sem cobrir a prévia.</p>,
          },
        ]}
        exporter={exporter}
        exportOptions={<SegmentedControl label="Formato" options={FORMATS} value={options.format} onChange={(format) => setOptions({ format })} />}
      />
    </>
  )
}
