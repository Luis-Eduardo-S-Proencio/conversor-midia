import { CircleAlert, Minus, Plus } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { IconButton } from '../../../components/ui/Button'
import { Icon } from '../../../components/ui/Icon'
import { Input } from '../../../components/ui/Input'
import { cx } from '../../../components/ui/cx'
import { MAX_GIF_SECONDS } from '../../../core/video/gif'
import { moveEdge } from '../../../core/video/gif-range'
import { TRIM_FIELDS, type TrimField, type TrimFocusRequest, type TrimRange } from '../../../core/video/trim'
import type { GifPlan } from './useGifTool'

const FIELD_LABELS: Record<TrimField, string> = { start: 'Início', end: 'Fim' }

const STEP_SECONDS = 0.1

interface TimeInputsProps {
  plan: GifPlan
  duration: number
  onField: (field: TrimField, text: string) => void
  onRange: (range: TrimRange) => void
  /** Leva o foco ao campo com problema, depois de uma tentativa de criar. */
  focusRequest?: TrimFocusRequest
  /** Os dois campos lado a lado (computador) ou um embaixo do outro (cartão do celular). */
  inline?: boolean
  disabled: boolean
}

/** Início e fim exatos: digitados, ou de 0,1 em 0,1 segundo pelos botões. */
export function TimeInputs({ plan, duration, onField, onRange, focusRequest, inline = false, disabled }: TimeInputsProps) {
  const id = useId()
  const errorId = `${id}-erro`
  const hintId = `${id}-dica`
  const inputs = useRef(new Map<TrimField, HTMLInputElement>())
  const { fields, error, range } = plan

  useEffect(() => {
    if (focusRequest) inputs.current.get(focusRequest.field)?.focus()
  }, [focusRequest])

  return (
    <div className="grid gap-2">
      <div className={cx(inline ? 'flex flex-wrap items-center gap-x-5 gap-y-2' : 'grid gap-2')}>
        {TRIM_FIELDS.map((field) => {
          const label = FIELD_LABELS[field]
          const wrong = error?.fields.includes(field)
          const nudge = (seconds: number) => onRange(moveEdge(range, field, range[field] + seconds, duration))
          return (
            <div key={field} className="flex items-center gap-1.5">
              <label htmlFor={`${id}-${field}`} className={cx('text-sm text-fg-muted', inline ? 'mr-1' : 'w-12')}>
                {label}
              </label>
              <IconButton icon={Minus} variant="secondary" label={`${label}: 0,1 segundo antes`} tooltipSide="above" disabled={disabled} onClick={() => nudge(-STEP_SECONDS)} />
              <div className={inline ? 'w-24' : 'min-w-0 flex-1'}>
                <Input
                  id={`${id}-${field}`}
                  ref={(element) => {
                    if (element) inputs.current.set(field, element)
                    else inputs.current.delete(field)
                  }}
                  value={fields[field]}
                  onChange={(event) => onField(field, event.currentTarget.value)}
                  placeholder="0:00,00"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={disabled}
                  className="h-11! px-1! text-center font-semibold"
                  aria-invalid={wrong || undefined}
                  aria-describedby={wrong ? `${errorId} ${hintId}` : hintId}
                />
              </div>
              <IconButton icon={Plus} variant="secondary" label={`${label}: 0,1 segundo depois`} tooltipSide="above" disabled={disabled} onClick={() => nudge(STEP_SECONDS)} />
            </div>
          )
        })}
      </div>
      {error && (
        // Valor errado aparece enquanto a pessoa digita, sem mudar o foco: é anunciado na hora.
        <p id={errorId} role={error.missing ? undefined : 'alert'} className="flex max-w-prose gap-1.5 text-sm text-danger">
          <Icon icon={CircleAlert} size="sm" className="mt-0.5" />
          <span>{error.message}</span>
        </p>
      )}
      <p id={hintId} className={inline ? 'sr-only' : 'text-xs text-fg-muted'}>
        {`No máximo ${MAX_GIF_SECONDS} segundos. Formato: 0:05,30.`}
      </p>
    </div>
  )
}
