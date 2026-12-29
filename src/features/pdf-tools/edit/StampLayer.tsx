import { useEffect, useState } from 'react'
import { cx } from '../../../components/ui/cx'
import { openBitmap } from '../../../core/image/open-bitmap'
import { toWinAnsi } from '../../../core/pdf/elements'
import { MARK_ASCENT, MARK_UNIT, markCorner, markPlaces, textMarkSize, textRuns, type MarkStamp, type Size, type Stamps, type TextStamp } from '../../../core/pdf/stamps'
import { CSS_FONTS, measureText } from './page-items'

/** A imagem da marca d'água: endereço temporário e medidas. */
function useMarkImage(blob: Blob | null): { url: string; size: Size } | null {
  const [image, setImage] = useState<{ blob: Blob; url: string; size: Size } | null>(null)
  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    let current = true
    openBitmap(blob).then(
      (bitmap) => {
        if (current) setImage({ blob, url, size: { width: bitmap.width, height: bitmap.height } })
        bitmap.close()
      },
      (error: unknown) => import.meta.env.DEV && console.warn(error),
    )
    return () => {
      current = false
      URL.revokeObjectURL(url)
    }
  }, [blob])
  return image && image.blob === blob ? image : null
}

function TextStampRuns({ stamp, position, size }: { stamp: TextStamp; position: number; size: Size }) {
  const index = stamp.pages.indexOf(position)
  if (index < 0) return null
  const runs = textRuns(stamp, index, size, (text, fontSize) => measureText(text, fontSize, stamp.family, stamp.bold))
  return (
    <>
      {runs.map((run, line) => (
        <text key={line} x={run.x} y={size.height - run.y} fontSize={stamp.size} fontFamily={CSS_FONTS[stamp.family]} fontWeight={stamp.bold ? 700 : 400} fill={stamp.color} style={{ whiteSpace: 'pre' }}>
          {run.text}
        </text>
      ))}
    </>
  )
}

function MarkRuns({ stamp, position, size }: { stamp: MarkStamp; position: number; size: Size }) {
  const { mark } = stamp
  const image = useMarkImage(mark.kind === 'image' ? mark.blob : null)
  if (!stamp.pages.includes(position)) return null
  const safe = mark.kind === 'text' ? toWinAnsi(mark.text).text : ''
  const markSize = mark.kind === 'text' ? textMarkSize(measureText(safe, MARK_UNIT, mark.family, mark.bold)) : image?.size
  if (!markSize) return null
  return (
    <g opacity={stamp.opacity}>
      {markPlaces(stamp, markSize, size).map((place, index) => {
        // O canto em volta do qual a marca gira, já na tela (y de cima para baixo, giro no outro sentido).
        const corner = markCorner(place, stamp.rotation)
        const x = corner.x
        const y = size.height - corner.y
        const turn = `rotate(${-stamp.rotation} ${x} ${y})`
        return mark.kind === 'text' ? (
          <text key={index} x={x} y={y} transform={turn} fontSize={(place.height / MARK_ASCENT) * MARK_UNIT} fontFamily={CSS_FONTS[mark.family]} fontWeight={mark.bold ? 700 : 400} fill={mark.color} style={{ whiteSpace: 'pre' }}>
            {safe}
          </text>
        ) : (
          image && <image key={index} href={image.url} x={x} y={y - place.height} width={place.width} height={place.height} transform={turn} preserveAspectRatio="none" />
        )
      })}
    </g>
  )
}

/** Numeração, cabeçalho e rodapé e marca d'água sobre a página, pelas mesmas contas do arquivo. */
export function StampLayer({ stamps, position, size }: { stamps: Stamps; position: number; size: Size }) {
  const { numbers, header, watermark } = stamps
  if (!numbers && !header && !watermark) return null
  const viewBox = `0 0 ${size.width} ${size.height}`
  // Atrás do conteúdo, a marca só aparece onde a página é mais clara do que ela: fica a cor mais escura das duas.
  const behind = watermark?.behind ?? false
  return (
    <>
      {watermark && (
        <svg aria-hidden="true" viewBox={viewBox} className={cx('pointer-events-none absolute inset-0 size-full', behind && 'mix-blend-darken')}>
          <MarkRuns stamp={watermark} position={position} size={size} />
        </svg>
      )}
      {(numbers || header) && (
        <svg aria-hidden="true" viewBox={viewBox} className="pointer-events-none absolute inset-0 size-full">
          {numbers && <TextStampRuns stamp={numbers} position={position} size={size} />}
          {header && <TextStampRuns stamp={header} position={position} size={size} />}
        </svg>
      )}
    </>
  )
}
