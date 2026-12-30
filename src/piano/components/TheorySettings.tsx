import { useState } from 'react'
import { Card, RaisedButton } from '../../shared/ui/ui'
import { openItems, TOPICS, type Topic } from '../practice/quiz'
import { useQuiz } from '../store/quizStore'

// Theory's settings (PIANO.md §7.6), a tab of the app's Settings: only starting
// a topic over. A tab of its own, as the piano side's asks for the keyboard.
export function TheorySettings() {
  return (
    <Card aria-label="Start over" className="flex flex-col gap-4 p-[18px]">
      <div>
        <b className="text-base">Start over</b>
        <div className="text-xs text-ink-muted">
          Closes a topic’s answers again and clears their grades. Daily time and
          streaks stay.
        </div>
      </div>
      {TOPICS.map((topic) => (
        <ResetRow key={topic.id} topic={topic} />
      ))}
    </Card>
  )
}

function ResetRow({ topic }: { topic: Topic }) {
  const record = useQuiz((s) => s.record[topic.id])
  const reset = useQuiz((s) => s.reset)
  const [asking, setAsking] = useState(false)
  if (asking) {
    return (
      <div className="flex flex-col gap-3 rounded-[16px] border-2 border-danger/40 bg-danger-tint p-3">
        <p className="text-sm font-semibold">
          Reset {topic.name}? Its open answers and grades start over.
        </p>
        <div className="flex gap-2">
          <RaisedButton
            size="sm"
            className="flex-1 border-danger! text-danger!"
            onClick={() => {
              reset(topic.id)
              setAsking(false)
            }}
          >
            Reset
          </RaisedButton>
          <RaisedButton
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={() => setAsking(false)}
          >
            Cancel
          </RaisedButton>
        </div>
      </div>
    )
  }
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex flex-col">
        <span className="font-extrabold">{topic.name}</span>
        <span className="text-sm text-ink-muted">
          {record === undefined
            ? 'Not started'
            : `${openItems(topic, record).length} of ${topic.items.length} open`}
        </span>
      </div>
      <RaisedButton
        size="sm"
        variant="outline"
        disabled={record === undefined}
        aria-label={`Reset ${topic.name}`}
        onClick={() => setAsking(true)}
      >
        Reset
      </RaisedButton>
    </div>
  )
}
