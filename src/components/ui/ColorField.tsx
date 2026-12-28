import { useState } from 'react'
import { DockOption } from './dock'
import { Field } from './Field'
import { Input } from './Input'

interface ColorFieldProps {
  label: string
  /** "#rrggbb". */
  value: string
  onChange: (value: string) => void
  hint?: string
  disabled?: boolean
}

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i

/** "#abc", "abc" e "aabbcc" viram "#aabbcc"; `null` quando não é uma cor. */
function normalizeHex(text: string): string | null {
  const digits = HEX.exec(text.trim())?.[1]
  if (!digits) return null
  return `#${digits.length === 3 ? Array.from(digits, (digit) => digit + digit).join('') : digits}`.toLowerCase()
}

/** Cor: o seletor do sistema e o código HEX ao lado. */
export function ColorField(props: ColorFieldProps) {
  return (
    <DockOption label={props.label} swatch={props.value} disabled={props.disabled}>
      <ColorControl {...props} />
    </DockOption>
  )
}

function ColorControl({ label, value, onChange, hint, disabled }: ColorFieldProps) {
  const [draft, setDraft] = useState<string>()
  return (
    <Field label={label} hint={hint}>
      {(control) => (
        <div className="flex gap-2">
          <input
            type="color"
            aria-label={`${label}: seletor de cor`}
            value={value}
            disabled={disabled}
            onChange={(event) => {
              setDraft(undefined)
              onChange(event.currentTarget.value)
            }}
            className="color-swatch h-10 w-14 shrink-0 cursor-pointer rounded-md border border-stroke bg-bg p-1 pointer-coarse:h-11"
          />
          <div className="min-w-0 flex-1">
            <Input
              {...control}
              value={draft ?? value}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              disabled={disabled}
              onChange={(event) => {
                const text = event.currentTarget.value
                const color = normalizeHex(text)
                setDraft(color === text ? undefined : text)
                if (color) onChange(color)
              }}
              onBlur={() => setDraft(undefined)}
            />
          </div>
        </div>
      )}
    </Field>
  )
}
