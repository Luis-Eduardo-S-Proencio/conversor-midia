import { ImagePlay } from 'lucide-react'
import { VideoToolPage } from '../shared/VideoToolPage'
import { GifWorkspace } from './GifWorkspace'
import { GIF_LABELS } from './settings'
import { useGifTool } from './useGifTool'

export function GifPage() {
  const gif = useGifTool()
  return (
    <VideoToolPage
      title="Criar GIF"
      labels={GIF_LABELS}
      actionIcon={ImagePlay}
      tool={gif.tool}
      canStart={gif.plan !== undefined}
      onStart={gif.apply}
      workspace={<GifWorkspace gif={gif} />}
    />
  )
}
