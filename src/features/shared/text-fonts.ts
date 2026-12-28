import { useEffect, useState } from 'react'
import type { TextFontId } from '../../core/video/text'
import { textFontLoader, type TextFace } from '../../workers/text-font-files'

const loadOther = typeof document === 'undefined' ? undefined : textFontLoader(document.fonts)

/**
 * Carrega a fonte de um texto na página antes de desenhar a prévia (o canvas não espera a fonte sozinho).
 * A do app já está declarada no CSS; as outras são registradas na primeira vez que alguém as escolhe.
 */
export function ensureTextFont(face: TextFontId | TextFace = 'inter'): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve()
  if (face === 'inter' || (typeof face === 'object' && face.font === 'inter' && !face.italic)) return document.fonts.load('700 32px "Inter Variable"').then(() => undefined)
  return loadOther ? loadOther(face) : Promise.resolve()
}

/** Conta as vezes que as fontes pedidas ficaram prontas: desenhe de novo quando o número muda. */
export function useFontsReady(fonts: ReadonlyArray<TextFontId | TextFace>): number {
  const [version, setVersion] = useState(0)
  const key = [...new Set(fonts.map((face) => JSON.stringify(face)))].sort().join('|')
  useEffect(() => {
    if (!key) return
    let alive = true
    Promise.all(key.split('|').map((face) => ensureTextFont(JSON.parse(face) as TextFontId | TextFace))).then(
      () => alive && setVersion((value) => value + 1),
      (error: unknown) => {
        if (import.meta.env.DEV) console.error(error) // sem a fonte, o texto aparece na do sistema
      },
    )
    return () => {
      alive = false
    }
  }, [key])
  return version
}
