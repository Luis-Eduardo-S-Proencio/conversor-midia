import { expect, test } from '@playwright/test'
import { LEGACY_TOOLS } from '../../src/app/catalog/legacy.ts'
import { PUBLIC_ROUTES } from './routes.ts'

// Todo endereço que o site já teve continua levando à função: o da própria ferramenta (conferido em layout.spec.ts)
// ou, quando ela entrou em outra, o dessa outra, no lugar certo.

const pages = new Map<string, string | RegExp>(PUBLIC_ROUTES.map(({ path, heading }) => [path, heading]))
// Os Metadados de fotos e de PDF: a ferramenta que os reuniu saiu do site a pedido (15/12/2026), e os endereços
// levam à página não encontrada (conferido em utility-tools.spec.ts).
const removed = new Set(['image-metadata', 'pdf-metadata'])
const retired = LEGACY_TOOLS.filter(({ id, path }) => !pages.has(path) && !removed.has(id))

/** Cada conversão do Converter PDF e cada função de Organizar páginas e do Editar PDF com lugar próprio abre com o nome dela. */
const OWN_NAMES = new Map([
  ['/documentos/unir', 'Juntar PDF'],
  ['/documentos/dividir', 'Dividir PDF'],
  ['/documentos/extrair-paginas', 'Extrair páginas'],
  ['/documentos/excluir-paginas', 'Excluir páginas'],
  ['/documentos/girar', 'Girar PDF'],
  ['/documentos/numerar', 'Numerar páginas'],
  ['/documentos/marca-dagua', 'Adicionar marca-d’água'],
  ['/documentos/pdf-para-word', 'PDF para Word'],
  ['/documentos/word-para-pdf', 'Word para PDF'],
  ['/documentos/pdf-para-excel', 'PDF para Excel'],
  ['/documentos/excel-para-pdf', 'Excel para PDF'],
  ['/documentos/pdf-para-powerpoint', 'PDF para PowerPoint'],
  ['/documentos/powerpoint-para-pdf', 'PowerPoint para PDF'],
  ['/documentos/pdf-para-imagem', 'PDF para imagem'],
  ['/documentos/imagens-para-pdf', 'Imagens para PDF'],
  ['/videos/extrair-audio', 'Extrair áudio'],
])

test('as 89 ferramentas de antes têm endereço: o próprio ou o da que ficou com a função', () => {
  expect(LEGACY_TOOLS).toHaveLength(90) // com o Cortar trecho, mais antigo
  for (const { id, path, home } of LEGACY_TOOLS) if (!pages.has(path)) expect(home, id).not.toBe(id)
})

for (const { path, query = '' } of retired) {
  test(`${path} leva à função equivalente`, async ({ page }) => {
    await page.goto(`${path}?origem=favorito`)
    await expect(page).not.toHaveURL(new RegExp(`${path}\\b`))
    const url = new URL(page.url())
    const heading = OWN_NAMES.get(path) ?? pages.get(url.pathname)
    expect(heading, url.pathname).toBeDefined()
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    for (const [key, value] of new URLSearchParams(query)) expect(url.searchParams.get(key)).toBe(value)
    expect(url.searchParams.get('origem')).toBe('favorito')

    // Aberto direto: o voltar leva à categoria, e não para fora do site.
    await page.getByRole('button', { name: 'Voltar' }).click()
    await expect(page).toHaveURL(new RegExp(`/${url.pathname.split('/')[1]}$`))
  })
}
