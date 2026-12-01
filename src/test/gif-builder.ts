/** GIF mínimo de teste: 1 × 1, com tabela de cores global, uma extensão e quantos quadros forem pedidos. */
import { concat } from './image-bytes'

export function encodeAnimatedGifForTest(frames: number): Uint8Array<ArrayBuffer> {
  const header = concat('GIF89a', [1, 0, 1, 0, 0x80, 0, 0], [0, 0, 0, 255, 255, 255])
  const loop = concat([0x21, 0xff, 11], 'NETSCAPE2.0', [3, 1, 0, 0, 0])
  const frame = concat([0x21, 0xf9, 4, 0, 10, 0, 0, 0], [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0], [2, 2, 0x44, 1, 0])
  return concat(header, loop, ...Array.from({ length: frames }, () => frame), [0x3b])
}
