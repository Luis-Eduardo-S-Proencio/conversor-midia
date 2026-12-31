import { expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { projectChanges, renderPlans, startProject, type VideoProject } from '../../../core/video/project'
import { ExportOptions } from './ExportSummary'

const project = startProject([{ id: 'a', name: 'a.mp4', duration: 10, width: 320, height: 240, hasAudio: true }])
const zoom = (id: number, start: number) => ({ id, start, end: start + 2, scale: 1.5, x: 0.5, y: 0.5 })

function renderSummary(edited: VideoProject, incomplete: string[] = []) {
  return render(
    <ExportOptions
      target="video"
      onTarget={() => {}}
      frames={{ mode: 'count', count: 10, every: 1, points: '', format: 'jpeg' }}
      onFrames={() => {}}
      cover={{ at: '0:00', side: 0, format: 'jpeg' }}
      onCover={() => {}}
      now={0}
      project={edited}
      pieces={edited.cut.pieces}
      plans={renderPlans(edited)}
      changes={projectChanges(edited)}
      total={10}
      hasAudio
      videos={1}
      output={{ width: 320, height: 240 }}
      extraTracks={false}
      incomplete={incomplete}
    />,
  )
}

it('o zoom entra no resumo e na explicação de como o vídeo é gravado', async () => {
  const screen = await renderSummary({ ...project, zooms: [zoom(1, 1), zoom(2, 6)] })
  await expect.element(screen.getByText('Zoom', { exact: true })).toBeVisible()
  expect(screen.getByText('Zoom', { exact: true }).element().nextElementSibling?.textContent).toBe('2 trechos')
  await expect.element(screen.getByText(/^Com textos, legendas, imagens, marca d’água, zoom, filtro ou ajustes, o vídeo é recodificado/)).toBeVisible()
})

it('sem zoom, o resumo não fala dele', async () => {
  const screen = await renderSummary(project)
  await expect.element(screen.getByText('Zoom', { exact: true })).not.toBeInTheDocument()
})

it('um vídeo incompleto é dito antes de exportar', async () => {
  const screen = await renderSummary(project, ['viagem.mp4 está incompleto.'])
  await expect.element(screen.getByText('viagem.mp4 está incompleto.')).toBeVisible()
})
