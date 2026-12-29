import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { ImproveOptions } from './ImproveOptions'
import { improveDefaults, type ImproveOptionValues } from './settings'

const options = (values: ImproveOptionValues, changes: Partial<Parameters<typeof ImproveOptions>[0]> = {}) => (
  <ImproveOptions values={values} onChange={() => {}} images={[{ width: 800, height: 600 }]} webpSupported {...changes} />
)

describe('ImproveOptions', () => {
  it('nitidez, ruído e tamanho podem ser usados juntos; o detalhe de cada um só aparece ligado', async () => {
    const screen = await render(options({ ...improveDefaults('sharpen'), method: 'math' }))
    await expect.element(screen.getByRole('slider', { name: 'Nitidez' })).toHaveValue('100')
    await expect.element(screen.getByRole('slider', { name: 'Largura do contorno' })).toBeVisible()
    await expect.element(screen.getByRole('slider', { name: 'Reduzir ruído' })).toHaveAttribute('aria-valuetext', 'Não')
    await expect.element(screen.getByRole('radio', { name: 'Original' })).toBeChecked()
    expect(screen.getByRole('slider', { name: 'Realce da ampliação' }).elements()).toHaveLength(0)

    await screen.rerender(options({ ...improveDefaults('upscale'), method: 'math', denoise: 40 }))
    await expect.element(screen.getByRole('radio', { name: '2×' })).toBeChecked()
    await expect.element(screen.getByRole('radio', { name: 'Cálculo' })).toBeChecked()
    await expect.element(screen.getByRole('slider', { name: 'Realce da ampliação' })).toHaveValue('40')
    await expect.element(screen.getByRole('slider', { name: 'Reduzir ruído' })).toHaveValue('40')
    expect(screen.getByRole('slider', { name: 'Largura do contorno' }).elements()).toHaveLength(0)
  })

  it('informa o que foi escolhido', async () => {
    const onChange = vi.fn()
    const screen = await render(options(improveDefaults('sharpen'), { onChange }))
    await screen.getByRole('radio', { name: '1,5×' }).click()
    expect(onChange).toHaveBeenLastCalledWith({ factor: '1.5' })
    await screen.getByLabelText('Salvar em').selectOptions('png')
    expect(onChange).toHaveBeenLastCalledWith({ format: 'png' })
  })

  it('diz que é por cálculo, sem inteligência artificial, e que os metadados saem', async () => {
    const screen = await render(options({ ...improveDefaults('sharpen'), method: 'math' }))
    await expect.element(screen.getByText(/sem inteligência artificial/)).toBeVisible()
    await expect.element(screen.getByText(/metadados são removidos/)).toBeVisible()
  })

  it('por cálculo e automático: sem os controles de força, com a cor e a luz', async () => {
    const onChange = vi.fn()
    const screen = await render(options({ ...improveDefaults('auto'), method: 'math' }, { onChange }))
    await expect.element(screen.getByRole('radio', { name: 'Automáticos' })).toBeChecked()
    await expect.element(screen.getByRole('switch', { name: 'Corrigir cor e luz' })).toBeChecked()
    expect(screen.getByRole('slider', { name: 'Nitidez' }).elements()).toHaveLength(0)
    await screen.getByRole('radio', { name: 'Manuais' }).click()
    expect(onChange).toHaveBeenLastCalledWith({ adjust: 'manual' })
  })

  it('com a inteligência artificial: o tipo da imagem e a textura da foto; num desenho, sem textura nem cor e luz', async () => {
    const onChange = vi.fn()
    const screen = await render(options(improveDefaults('auto'), { onChange }))
    const kinds = screen.getByRole('radiogroup', { name: 'Tipo de imagem' })
    await expect.element(kinds.getByRole('radio', { name: 'Automático' })).toBeChecked()
    await expect.element(screen.getByRole('radio', { name: 'Preservar' })).toBeVisible()
    await kinds.getByRole('radio', { name: 'Desenho ou texto' }).click()
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'drawing' })
    await screen.rerender(options({ ...improveDefaults('auto'), kind: 'drawing' }))
    expect(screen.getByRole('radio', { name: 'Preservar' }).elements()).toHaveLength(0)
    expect(screen.getByRole('switch', { name: 'Corrigir cor e luz' }).elements()).toHaveLength(0)
    // O tipo só vale para o modelo: por cálculo, a correção continua à vista de quem a deixou ligada.
    await screen.rerender(options({ ...improveDefaults('auto'), kind: 'drawing', method: 'math' }))
    await expect.element(screen.getByRole('switch', { name: 'Corrigir cor e luz' })).toBeChecked()
  })

  it('a inteligência artificial é o padrão: o ruído fica com o modelo, e o aviso diz o download e o que ele inventa', async () => {
    const onChange = vi.fn()
    const screen = await render(options({ ...improveDefaults('upscale'), denoise: 40 }, { onChange }))
    await expect.element(screen.getByRole('radio', { name: 'Inteligência artificial' })).toBeChecked()
    expect(screen.getByRole('slider', { name: 'Reduzir ruído' }).elements()).toHaveLength(0)
    expect(screen.getByRole('slider', { name: 'Realce da ampliação' }).elements()).toHaveLength(0)
    await expect.element(screen.getByText(/modelos de inteligência artificial \(20,6 MB\) são baixados/)).toBeVisible()
    await expect.element(screen.getByText(/podem não corresponder aos reais/)).toBeVisible()
    expect(screen.getByText(/Foto grande/).elements()).toHaveLength(0)
    await screen.getByRole('radio', { name: 'Cálculo' }).click()
    expect(onChange).toHaveBeenLastCalledWith({ method: 'math' })
  })

  it('foto grande: avisa quanto tempo o modelo leva, só com a inteligência artificial', async () => {
    const large = [{ width: 4000, height: 3000 }]
    const screen = await render(options(improveDefaults('upscale'), { images: large }))
    await expect.element(screen.getByText(/Foto grande: com a inteligência artificial, o processamento leva cerca de 8 minutos em um computador/)).toBeVisible()
    await screen.rerender(options({ ...improveDefaults('upscale'), method: 'math' }, { images: large }))
    expect(screen.getByText(/Foto grande/).elements()).toHaveLength(0)
  })

  it('foto grande: só acima de 4 megapixels, com o tempo da maior foto que será processada', async () => {
    const [limit, medium, large] = [{ width: 2000, height: 2000 }, { width: 3000, height: 2000 }, { width: 6000, height: 4000 }]
    const values = { ...improveDefaults('upscale'), factor: '4' as const }
    const screen = await render(options(values, { images: [limit] }))
    await expect.element(screen.getByRole('radio', { name: 'Inteligência artificial' })).toBeVisible()
    expect(screen.getByText(/Foto grande/).elements()).toHaveLength(0)
    // Em 4×, a de 24 megapixels passaria do máximo e não é processada: vale o tempo da de 6.
    await screen.rerender(options(values, { images: [limit, medium, large] }))
    await expect.element(screen.getByText(/o processamento da maior foto leva cerca de 4 minutos/)).toBeVisible()
    await screen.rerender(options({ ...values, factor: '2' }, { images: [limit, medium, large] }))
    await expect.element(screen.getByText(/o processamento da maior foto leva cerca de 16 minutos/)).toBeVisible()
  })

  it('com a placa de vídeo: o download dela, e o aviso só acima de 12 megapixels, com o tempo dela', async () => {
    const screen = await render(options(improveDefaults('upscale'), { device: 'gpu', images: [{ width: 4000, height: 3000 }] }))
    await expect.element(screen.getByText(/modelos de inteligência artificial \(32,6 MB\) são baixados/)).toBeVisible()
    expect(screen.getByText(/Foto grande/).elements()).toHaveLength(0)
    await screen.rerender(options(improveDefaults('upscale'), { device: 'gpu', images: [{ width: 6000, height: 4000 }] }))
    await expect.element(screen.getByText(/leva cerca de 6 minutos com a placa de vídeo deste computador/)).toBeVisible()
  })

  it('no celular, sem a inteligência artificial: a escolha não aparece', async () => {
    const screen = await render(options({ ...improveDefaults('upscale'), method: 'math' }, { aiAvailable: false }))
    await expect.element(screen.getByRole('slider', { name: 'Realce da ampliação' })).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Inteligência artificial' }).elements()).toHaveLength(0)
    expect(screen.getByRole('radio', { name: 'Cálculo' }).elements()).toHaveLength(0)
  })

  it('avisa quando só algumas passam do limite', async () => {
    const values = { ...improveDefaults('upscale'), factor: '4' as const }
    const [small, large] = [{ width: 800, height: 600 }, { width: 5000, height: 4000 }]
    const screen = await render(options(values, { images: [small, large] }))
    await expect.element(screen.getByText(/1 das imagens ultrapassaria 268 megapixels/)).toBeVisible()
    await screen.rerender(options(values, { images: [small, large, large] }))
    await expect.element(screen.getByText(/2 das imagens ultrapassariam 268 megapixels/)).toBeVisible()
    await screen.rerender(options(values, { images: [small] }))
    expect(screen.getByText(/megapixels/).elements()).toHaveLength(0)
  })
})
