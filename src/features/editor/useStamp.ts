import { useState } from 'react'

/** Muda só quando alguma das partes muda: diz se o resultado pronto ainda vale. */
export function useStamp(...parts: unknown[]): unknown {
  const [stamp, setStamp] = useState(parts)
  if (parts.some((part, index) => part !== stamp[index])) setStamp(parts)
  return stamp
}
