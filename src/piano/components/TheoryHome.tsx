import { useEffect } from 'react'
import { Card } from '../../shared/ui/ui'
import { openItems, RUN_LENGTH, topicGrade, TOPICS } from '../practice/quiz'
import type { Topic, TopicId } from '../practice/quiz'
import { useQuiz } from '../store/quizStore'
import { gradeText } from './grades'
import { loadStaff } from './loadStaff'

// Theory's Home (PIANO.md §7.1): a card per topic, and a tap starts it. Nothing
// here asks for a keyboard.
export function TheoryHome({ onStart }: { onStart: (id: TopicId) => void }) {
  useEffect(() => void loadStaff(), [])
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] text-ink-muted">
        No piano needed. Tap a topic for {RUN_LENGTH} questions.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        {TOPICS.map((topic) => (
          <TopicCard
            key={topic.id}
            topic={topic}
            onStart={() => onStart(topic.id)}
          />
        ))}
      </div>
    </div>
  )
}

function TopicCard({ topic, onStart }: { topic: Topic; onStart: () => void }) {
  const record = useQuiz((s) => s.record[topic.id])
  const grade = topicGrade(topic, record ?? {})
  const open = openItems(topic, record ?? {}).length
  return (
    <button
      type="button"
      onClick={onStart}
      className="text-left transition-transform active:translate-y-[2px]"
    >
      <Card className="flex items-center justify-between gap-3 p-4">
        <span className="flex flex-col">
          <span className="text-xl font-extrabold">{topic.name}</span>
          <span className="text-sm font-semibold text-ink-muted">
            {open} of {topic.items.length} open
          </span>
        </span>
        <span
          className={`text-3xl font-extrabold ${gradeText(grade ?? 'pending')}`}
        >
          {grade ?? '—'}
        </span>
      </Card>
    </button>
  )
}
