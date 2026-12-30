// Theory (PIANO.md §6.12): what its topics ask, and how their answers open.
import { KEY_SIGNATURES } from './keys'
import type { Topic, TopicId } from './quiz'

export * from './quiz'
export * from './keys'

// In Home's order.
export const TOPICS: readonly Topic[] = [KEY_SIGNATURES]

export function getTopic(id: TopicId): Topic {
  const topic = TOPICS.find((topic) => topic.id === id)
  if (topic === undefined) throw new Error(`Unknown topic: ${id}`)
  return topic
}
