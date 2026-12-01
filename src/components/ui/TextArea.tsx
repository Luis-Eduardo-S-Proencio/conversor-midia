import type { ComponentProps } from 'react'
import { cx } from './cx'

/** Texto em várias linhas, com a aparência dos campos. */
export function TextArea({ className, ...rest }: ComponentProps<'textarea'>) {
  return (
    <textarea
      rows={4}
      {...rest}
      className={cx(
        'w-full resize-y rounded-md border border-stroke bg-bg px-3 py-2.5 text-base text-fg placeholder:text-fg-subtle disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger',
        className,
      )}
    />
  )
}
