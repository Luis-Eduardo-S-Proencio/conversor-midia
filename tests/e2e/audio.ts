import { expect } from '@playwright/test'
import type { Payload } from './kit-tool.ts'

// Sons de teste e como conferir o que sai: WAV montado aqui e lido direto do arquivo, sem decodificador.

export const RATE = 48_000

/** Trechos de tom (Hz) ou silêncio (0), em segundos. */
export function makeWav(parts: ReadonlyArray<readonly [frequency: number, seconds: number, level?: number]>, name = 'som.wav'): Payload {
  const samples: number[] = []
  for (const [frequency, seconds, level = 0.5] of parts) {
    for (let index = 0; index < seconds * RATE; index += 1) samples.push(frequency === 0 ? 0 : level * Math.sin((2 * Math.PI * frequency * index) / RATE))
  }
  const buffer = Buffer.alloc(44 + samples.length * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples.length * 2, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(RATE, 24)
  buffer.writeUInt32LE(RATE * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples.length * 2, 40)
  for (const [index, value] of samples.entries()) buffer.writeInt16LE(Math.round(value * 32767), 44 + index * 2)
  return { name, mimeType: 'audio/wav', buffer }
}

/** Chiado constante por cima do som (sempre o mesmo, para o teste repetir igual). */
export function addHiss(payload: Payload, amount = 1200): Payload {
  let seed = 7
  for (let at = 44; at < payload.buffer.length; at += 2) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    payload.buffer.writeInt16LE(Math.max(-32768, Math.min(32767, payload.buffer.readInt16LE(at) + Math.round((seed / 2147483648 - 0.5) * amount))), at)
  }
  return payload
}

export interface Sound {
  rate: number
  samples: Float32Array
  seconds: number
}

/** Primeiro canal de um WAV de 16 bits. */
export function readWav(bytes: Uint8Array): Sound {
  const buffer = Buffer.from(bytes)
  expect(buffer.toString('latin1', 0, 4)).toBe('RIFF')
  let at = 12
  let channels = 1
  let rate = RATE
  for (;;) {
    const id = buffer.toString('latin1', at, at + 4)
    const size = buffer.readUInt32LE(at + 4)
    if (id === 'fmt ') {
      channels = buffer.readUInt16LE(at + 10)
      rate = buffer.readUInt32LE(at + 12)
    }
    if (id === 'data') {
      const count = Math.floor(Math.min(size, buffer.length - at - 8) / 2 / channels)
      const samples = Float32Array.from({ length: count }, (_, index) => buffer.readInt16LE(at + 8 + index * 2 * channels) / 32768)
      return { rate, samples, seconds: count / rate }
    }
    at += 8 + size + (size % 2)
  }
}

export const rms = ({ samples, rate }: Sound, from: number, to: number) => {
  const part = samples.subarray(Math.round(from * rate), Math.round(to * rate))
  return Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / Math.max(1, part.length))
}

/** Frequência pelos cruzamentos do zero. */
export function pitch({ samples, rate }: Sound, from: number, to: number): number {
  const part = samples.subarray(Math.round(from * rate), Math.round(to * rate))
  let crossings = 0
  for (let index = 1; index < part.length; index += 1) if ((part[index - 1] ?? 0) < 0 && (part[index] ?? 0) >= 0) crossings += 1
  return crossings / (to - from)
}
