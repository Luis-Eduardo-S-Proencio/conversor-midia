import { useEffect, useLayoutEffect, useState } from 'react'
import { MAIN_VIEW, ProjectPlayer, type PlaybackInput, type PlayerView } from './project-player'

/**
 * A prévia do projeto (`ProjectPlayer`) ligada à tela: o ponto da linha, se está tocando e qual player está à
 * vista. `input` deve mudar só quando algo dele muda (useMemo): cada mudança para a reprodução e mostra o quadro.
 */
export function useProjectPlayer(input: PlaybackInput) {
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [view, setView] = useState<PlayerView>(MAIN_VIEW)
  const [player] = useState(() => new ProjectPlayer(input, { time: setTime, playing: setPlaying, view: setView }))

  useLayoutEffect(() => player.setInput(input), [player, input])
  useEffect(() => () => player.dispose(), [player])

  return { player, time, playing, view }
}
