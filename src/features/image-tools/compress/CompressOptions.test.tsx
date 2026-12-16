import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { CompressOptions } from './CompressOptions'
import { DEFAULT_COMPRESS, type CompressSettings } from './settings'

const at = (changes: Partial<CompressSettings> = {}): CompressSettings => ({ ...DEFAULT_COMPRESS, ...changes })
const SITES = at({ mode: 'sites' })

describe('CompressOptions: equilibrado', () => {
  it('oferece os níveis, com Média como explicação inicial, e a qualidade só no Livre', async () => {
    const screen = await render(<CompressOptions settings={at()} onChange={() => {}} formats={['jpeg']} webpSupported />)
    await expect.element(screen.getByRole('radiogroup', { name: 'Nível de compressão' })).toBeVisible()
    await expect.element(screen.getByRole('radio', { name: 'Média' })).toBeChecked()
    await expect.element(screen.getByText('Bom equilíbrio entre tamanho e qualidade.')).toBeVisible()
    expect(screen.getByRole('slider', { name: 'Qualidade' }).elements()).toHaveLength(0)

    await screen.rerender(<CompressOptions settings={at({ level: 'custom', customQuality: 40 })} onChange={() => {}} formats={['jpeg']} webpSupported />)
    await expect.element(screen.getByRole('slider', { name: 'Qualidade' })).toHaveValue('40')
  })

  it('"Livre" parte da qualidade do nível em que a pessoa estava', async () => {
    const onChange = vi.fn()
    const screen = await render(<CompressOptions settings={at({ level: 'strong' })} onChange={onChange} formats={['jpeg']} webpSupported />)
    await screen.getByRole('radio', { name: 'Leve' }).click()
    expect(onChange).toHaveBeenLastCalledWith({ level: 'light' })
    await screen.getByRole('radio', { name: 'Livre' }).click()
    expect(onChange).toHaveBeenLastCalledWith({ level: 'custom', customQuality: 50 })
  })

  it('explica que PNG sai em WEBP só quando há PNG', async () => {
    const screen = await render(<CompressOptions settings={at()} onChange={() => {}} formats={['jpeg']} webpSupported />)
    expect(screen.getByText(/PNG é salvo em WEBP/).elements()).toHaveLength(0)

    await screen.rerender(<CompressOptions settings={at()} onChange={() => {}} formats={['jpeg', 'png']} webpSupported />)
    await expect.element(screen.getByText(/PNG é salvo em WEBP/)).toBeVisible()
    await screen.rerender(<CompressOptions settings={at()} onChange={() => {}} formats={['tiff']} webpSupported />)
    await expect.element(screen.getByText(/TIFF são salvos em WEBP/)).toBeVisible()
  })

  it('sem WEBP no navegador, explica o que acontece com PNG e WEBP', async () => {
    const screen = await render(<CompressOptions settings={at()} onChange={() => {}} formats={['png']} webpSupported={false} />)
    await expect.element(screen.getByText(/Neste navegador, PNG e WEBP sem transparência são salvos em JPG/)).toBeVisible()
  })

  it('avisa sobre metadados e sobre manter a original quando não houver ganho', async () => {
    const screen = await render(<CompressOptions settings={at()} onChange={() => {}} formats={['jpeg']} webpSupported />)
    await expect.element(screen.getByText(/A compressão remove metadados/)).toBeVisible()
    await expect.element(screen.getByText(/a original é mantida/)).toBeVisible()
  })

  it('desativado durante a compressão', async () => {
    const screen = await render(<CompressOptions settings={at()} onChange={() => {}} formats={['jpeg']} webpSupported disabled />)
    await expect.element(screen.getByRole('radio', { name: 'Leve' })).toBeDisabled()
    await expect.element(screen.getByRole('radio', { name: 'Para sites' })).toBeDisabled()
  })
})

describe('CompressOptions: para sites', () => {
  it('troca de modo e mostra maior lado, formato e qualidade', async () => {
    const onChange = vi.fn()
    const screen = await render(<CompressOptions settings={at()} onChange={onChange} formats={['jpeg']} webpSupported />)
    await screen.getByRole('radio', { name: 'Para sites' }).click()
    expect(onChange).toHaveBeenLastCalledWith({ mode: 'sites' })

    await screen.rerender(<CompressOptions settings={SITES} onChange={onChange} formats={['jpeg']} webpSupported />)
    await expect.element(screen.getByLabelText('Maior lado')).toHaveValue('1600')
    await expect.element(screen.getByLabelText('Salvar em')).toHaveValue('webp')
    await screen.getByLabelText('Maior lado').selectOptions('0')
    expect(onChange).toHaveBeenLastCalledWith({ side: 0 })
    await screen.getByLabelText('Salvar em').selectOptions('avif')
    expect(onChange).toHaveBeenLastCalledWith({ format: 'avif' })
    expect(screen.getByRole('radiogroup', { name: 'Nível de compressão' }).elements()).toHaveLength(0)
  })

  it('PNG não tem qualidade; AVIF avisa que demora', async () => {
    const screen = await render(<CompressOptions settings={{ ...SITES, format: 'png' }} onChange={() => {}} formats={['jpeg']} webpSupported />)
    expect(screen.getByRole('slider', { name: 'Qualidade' }).elements()).toHaveLength(0)
    await screen.rerender(<CompressOptions settings={{ ...SITES, format: 'avif' }} onChange={() => {}} formats={['jpeg']} webpSupported />)
    await expect.element(screen.getByText(/leva mais tempo para salvar/)).toBeVisible()
  })

  it('sem WEBP no navegador, o campo mostra o que vai acontecer de verdade', async () => {
    const screen = await render(<CompressOptions settings={SITES} onChange={() => {}} formats={['jpeg']} webpSupported={false} />)
    await expect.element(screen.getByLabelText('Salvar em')).toHaveValue('same')
    await expect.element(screen.getByText(/não gera WEBP/)).toBeVisible()
  })
})
