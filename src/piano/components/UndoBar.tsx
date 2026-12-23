import { RaisedButton } from '../../shared/ui/ui'

// What was just done, and its way back, in sight wherever the page is scrolled.
export function UndoBar({
  text,
  onUndo,
}: {
  text: string
  onUndo?: () => void
}) {
  return (
    <div
      role="status"
      className="sticky bottom-3 z-10 flex items-center gap-3 rounded-[16px] border-2 border-info-border bg-info-tint px-4 py-2.5 text-[15px] font-semibold text-info-light shadow-hard"
    >
      <span className="min-w-0 flex-1">{text}</span>
      {onUndo !== undefined && (
        <RaisedButton size="sm" onClick={onUndo}>
          Undo
        </RaisedButton>
      )}
    </div>
  )
}
