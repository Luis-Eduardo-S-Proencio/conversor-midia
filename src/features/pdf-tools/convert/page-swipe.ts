/** De que lados há página para onde ir. */
export interface SwipeSides {
  previous: boolean
  next: boolean
}

/** -1: a página anterior; 1: a próxima; 0: fica na mesma. */
export type SwipeStep = -1 | 0 | 1

/** Arrastar além desta parte da largura troca de página, mesmo devagar. */
const TURN_SHARE = 0.25
/** Mais rápido que isto (px/ms), basta um toque curto. */
const FLICK_SPEED = 0.4
/** Sem página daquele lado, ela anda só esta parte do que o dedo andou. */
const RESISTANCE = 0.2

/** Para onde vai a página quando o dedo solta. O dedo para a esquerda (negativo) traz a próxima. */
export function swipeStep({ offset, speed, width }: { offset: number; speed: number; width: number }, sides: SwipeSides): SwipeStep {
  const direction = Math.sign(offset)
  const flick = Math.abs(speed) >= FLICK_SPEED
  // Voltando depressa, a pessoa desistiu, por mais longe que tenha ido.
  const turns = flick ? Math.sign(speed) === direction : Math.abs(offset) >= width * TURN_SHARE
  if (!turns) return 0
  if (direction < 0) return sides.next ? 1 : 0
  return direction > 0 && sides.previous ? -1 : 0
}

/** Quanto a página anda com o dedo: igual a ele, ou bem menos quando não há para onde ir. */
export function swipeOffset(offset: number, sides: SwipeSides): number {
  const open = offset < 0 ? sides.next : sides.previous
  return open ? offset : offset * RESISTANCE
}
