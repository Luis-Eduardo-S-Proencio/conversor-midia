import { Info, Paperclip, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { FilePickerButton } from '../../components/tool/FilePickerButton'
import { IconButton } from '../../components/ui/Button'
import { ColorField } from '../../components/ui/ColorField'
import { DockOption } from '../../components/ui/dock'
import { Field } from '../../components/ui/Field'
import { Icon } from '../../components/ui/Icon'
import { Input } from '../../components/ui/Input'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Select } from '../../components/ui/Select'
import { Slider } from '../../components/ui/Slider'
import { TextArea } from '../../components/ui/TextArea'
import { Toggle } from '../../components/ui/Toggle'
import { acceptOf, type FileKind } from '../../core/file-kind'
import { problemOf, takeFile } from '../shared/take-file'
import type { FieldSpec } from './types'

interface OptionFieldsProps<O extends object> {
  fields: readonly FieldSpec<O>[]
  options: O
  onChange: (changes: Partial<O>) => void
  disabled: boolean
}

interface NumberInputProps {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  unit?: string
  hint?: React.ReactNode
  disabled: boolean
  onChange: (value: number) => void
}

/** Número com rascunho: enquanto a pessoa digita, o campo aceita qualquer texto; só vale o que cabe nos limites. */
export function NumberInput({ label, value, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1, unit, hint, disabled, onChange }: NumberInputProps) {
  const [draft, setDraft] = useState<string>()
  const parsed = draft === undefined ? value : Number(draft.replace(',', '.'))
  const valid = draft === undefined || (draft.trim() !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max)
  const error = valid ? undefined : `Use um número de ${min} a ${max}.`
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <Input
          {...control}
          inputMode={Number.isInteger(step) ? 'numeric' : 'decimal'}
          value={draft ?? String(value).replace('.', ',')}
          unit={unit}
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => {
            const text = event.currentTarget.value
            setDraft(text)
            const number = Number(text.replace(',', '.'))
            if (text.trim() !== '' && Number.isFinite(number) && number >= min && number <= max) onChange(Number.isInteger(step) ? Math.round(number) : number)
          }}
          onBlur={() => setDraft(undefined)}
        />
      )}
    </Field>
  )
}

interface FileFieldProps {
  label: string
  button: string
  kinds: readonly FileKind[]
  value: File | null
  hint?: React.ReactNode
  disabled: boolean
  onChange: (file: File | null) => void
}

function FileField({ label, button, kinds, value, hint, disabled, onChange }: FileFieldProps) {
  const [error, setError] = useState('')
  // Copiar o arquivo leva um instante: quem recebe é a tela de agora, com o que mudou nesse meio-tempo.
  const deliver = useRef(onChange)
  useLayoutEffect(() => {
    deliver.current = onChange
  })
  async function pick([file]: File[]) {
    if (!file) return
    setError('')
    try {
      const kept = await takeFile(file, kinds)
      deliver.current(kept)
    } catch (failure) {
      setError(problemOf(failure, 'Não foi possível abrir este arquivo.'))
    }
  }
  return (
    <DockOption label={label}>
      <div className="grid gap-2">
        <p className="text-sm font-medium text-fg">{label}</p>
        {value ? (
          <div className="flex items-center gap-2 rounded-md border border-border bg-surface-2 py-1 pr-1 pl-3">
            <Icon icon={Paperclip} size="sm" className="text-fg-subtle" />
            <span className="min-w-0 flex-1 truncate text-sm text-fg">{value.name}</span>
            <IconButton icon={X} size="sm" label={`Remover ${value.name}`} disabled={disabled} tooltipAlign="end" onClick={() => onChange(null)} />
          </div>
        ) : (
          <FilePickerButton accept={acceptOf(kinds)} multiple={false} disabled={disabled} onFiles={(files) => void pick(files)}>
            {button}
          </FilePickerButton>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {hint && <p className="text-xs text-fg-subtle">{hint}</p>}
      </div>
    </DockOption>
  )
}

/** As opções de uma ferramenta, a partir da descrição dela. */
export function OptionFields<O extends object>({ fields, options, onChange, disabled }: OptionFieldsProps<O>) {
  const set = (key: string, value: unknown) => onChange({ [key]: value } as Partial<O>)
  const get = (key: string) => (options as Record<string, unknown>)[key]

  return (
    <div className="grid gap-5">
      {fields.map((field, index) => {
        if (field.when && !field.when(options)) return null
        const hint = typeof field.hint === 'function' ? field.hint(options) : field.hint
        if (field.type === 'note') {
          return (
            <p key={`nota-${index}`} className="flex gap-2 text-xs text-fg-subtle">
              <Icon icon={Info} size="sm" className="mt-px" />
              <span>{field.text}</span>
            </p>
          )
        }
        const value = get(field.key)
        switch (field.type) {
          case 'segmented':
            return (
              <DockOption key={field.key} label={field.label}>
                <div className="grid gap-2">
                  <SegmentedControl label={field.label} options={field.options} value={String(value)} columns={field.columns} disabled={disabled} onChange={(next) => set(field.key, next)} />
                  {hint && <p className="text-xs text-fg-subtle">{hint}</p>}
                </div>
              </DockOption>
            )
          case 'select':
            return (
              <Field key={field.key} label={field.label} hint={hint}>
                {(control) => <Select {...control} options={field.options} value={field.shown ?? String(value)} disabled={disabled} onChange={(next) => set(field.key, next)} />}
              </Field>
            )
          case 'slider':
            return (
              <Slider key={field.key} label={field.label} value={Number(value)} min={field.min} max={field.max} step={field.step} formatValue={field.format} hint={hint} disabled={disabled} onChange={(next) => set(field.key, next)} />
            )
          case 'number':
            return (
              <NumberInput key={field.key} label={field.label} value={Number(value)} min={field.min} max={field.max} step={field.step} unit={field.unit} hint={hint} disabled={disabled} onChange={(next) => set(field.key, next)} />
            )
          case 'text':
            return (
              <Field key={field.key} label={field.label} hint={hint} error={field.error?.(options) ?? undefined}>
                {(control) =>
                  field.multiline ? (
                    <TextArea {...control} value={String(value)} placeholder={field.placeholder} maxLength={field.maxLength} disabled={disabled} onChange={(event) => set(field.key, event.currentTarget.value)} />
                  ) : (
                    <Input
                      {...control}
                      type={field.password ? 'password' : 'text'}
                      autoComplete={field.password ? 'new-password' : 'off'}
                      value={String(value)}
                      placeholder={field.placeholder}
                      maxLength={field.maxLength}
                      disabled={disabled}
                      onChange={(event) => set(field.key, event.currentTarget.value)}
                    />
                  )
                }
              </Field>
            )
          case 'toggle':
            return <Toggle key={field.key} label={field.label} checked={Boolean(value)} hint={hint} disabled={disabled} onChange={(next) => set(field.key, next)} />
          case 'color':
            return <ColorField key={field.key} label={field.label} value={String(value)} disabled={disabled} onChange={(next) => set(field.key, next)} />
          case 'file':
            return (
              <FileField key={field.key} label={field.label} button={field.button} kinds={field.kinds} value={value instanceof File ? value : null} hint={hint} disabled={disabled} onChange={(next) => set(field.key, next)} />
            )
        }
      })}
    </div>
  )
}
