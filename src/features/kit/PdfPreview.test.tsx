import { PDFDocument } from '@cantoo/pdf-lib'
import { expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { PdfPreview } from './PdfPreview'

async function pdfOf(sizes: ReadonlyArray<[number, number]>): Promise<Blob> {
  const doc = await PDFDocument.create()
  for (const size of sizes) doc.addPage(size)
  return new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' })
}

// O Baixar fica logo abaixo: se a prévia crescesse ao abrir as páginas, ele desceria debaixo do cursor.
it.each([
  ['páginas altas', [[595, 842], [595, 842]]],
  ['uma página larga e baixa', [[900, 200]]],
] as Array<[string, Array<[number, number]>]>)('no painel de exportar, a altura não muda quando as páginas chegam: %s', async (_, sizes) => {
  const screen = await render(
    <div style={{ width: 440 }}>
      <PdfPreview file={await pdfOf(sizes)} name="teste.pdf" short />
    </div>,
  )
  const section = screen.getByRole('region', { name: 'Páginas de teste.pdf' })
  await expect.element(section).toBeVisible()
  const before = section.element().getBoundingClientRect().height
  await expect.element(screen.getByRole('img', { name: `Página 1 de ${sizes.length}` })).toBeVisible()
  expect(section.element().getBoundingClientRect().height).toBe(before)
})
