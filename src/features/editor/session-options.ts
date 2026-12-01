import { useCallback, useState } from 'react'

const PREFIX = 'media-tools:opcoes:'

/** Quem confere cada opção guardada: o que está no armazenamento pode ser de outra versão ou ter sido mexido. */
export type OptionChecks<T> = { readonly [K in keyof T]: (value: unknown) => boolean }

function load<T extends object>(key: string, defaults: T, checks: OptionChecks<T>): T {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(PREFIX + key) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return defaults
    const valid = Object.entries(saved).filter(([name, value]) => Object.hasOwn(checks, name) && checks[name as keyof T](value))
    return { ...defaults, ...Object.fromEntries(valid) }
  } catch {
    return defaults // sem acesso ao armazenamento, ou conteúdo inválido: as opções de sempre
  }
}

/**
 * Opções de um editor (formato, qualidade) que continuam enquanto a aba está aberta. Só opções: nunca arquivos,
 * nomes de arquivo nem textos da edição.
 */
export function useSessionOptions<T extends object>(key: string, defaults: T, checks: OptionChecks<T>): [T, (changes: Partial<T>) => void] {
  const [options, setOptions] = useState(() => load(key, defaults, checks))
  const change = useCallback(
    (changes: Partial<T>) => {
      const next = { ...options, ...changes }
      setOptions(next)
      try {
        sessionStorage.setItem(PREFIX + key, JSON.stringify(next))
      } catch {
        // Sem espaço ou sem permissão: as opções valem só nesta tela.
      }
    },
    [key, options],
  )
  return [options, change]
}
