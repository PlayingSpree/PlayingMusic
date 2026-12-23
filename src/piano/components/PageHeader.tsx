import { useEffect, useRef, type ReactNode } from 'react'
import { RaisedButton } from '../../shared/ui/ui'

export function PageHeader({
  title,
  back,
  onBack,
  children,
}: {
  title: string
  back: string
  onBack: () => void
  children?: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  // The pages share one scroller, so each starts at its top.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'end' })
  }, [])
  return (
    <header ref={ref} className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
      <RaisedButton
        variant="outline"
        size="sm"
        className="flex-none"
        onClick={onBack}
      >
        {back}
      </RaisedButton>
      <h1 className="min-w-0 flex-1 text-2xl leading-tight font-extrabold">
        {title}
      </h1>
      {children}
    </header>
  )
}
