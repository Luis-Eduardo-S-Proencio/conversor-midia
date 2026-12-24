import { describe, expect, it } from 'vitest'
import { TOOL_HELP } from './catalog/tool-help'
import { ALL_TOOLS, openedAs, toolById } from './tool-catalog'

describe('o "?" das ferramentas', () => {
  it('toda ferramenta e toda função com nome próprio na página têm explicação', () => {
    const shown = ALL_TOOLS.flatMap((tool) => [tool, ...(tool.features ?? []).filter(({ alsoIn }) => alsoIn?.includes(tool.media))])
    expect(shown.filter(({ id }) => !TOOL_HELP[id]).map(({ title }) => title)).toEqual([])
  })

  it('só explica o que existe no catálogo', () => {
    const ids = new Set(ALL_TOOLS.flatMap((tool) => [tool.id, ...(tool.features ?? []).map(({ id }) => id)]))
    expect(Object.keys(TOOL_HELP).filter((id) => !ids.has(id))).toEqual([])
  })

  it('textos curtos, em frases completas e com o vocabulário da interface', () => {
    for (const [id, text] of Object.entries(TOOL_HELP)) {
      expect(text.length, id).toBeLessThanOrEqual(170)
      expect(text, id).toMatch(/^[A-Z].*\.$/)
      expect(text, id).not.toMatch(/\b(só|tirar|tire|devolver|som|num|pôr|ponha)\b/i)
    }
  })

  it('segue o nome na tela: a função aberta ou, sem ela, a ferramenta', () => {
    expect(openedAs(toolById('pdf-convert'), 'PDF para Word').id).toBe('document-pdf-to-word')
    expect(openedAs(toolById('pdf-convert'), 'Converter PDF').id).toBe('pdf-convert')
  })
})
