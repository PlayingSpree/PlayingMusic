// Web Audio (PIANO.md §9): a shared context for the correct-chime, the
// key-press piano synth and the §6.5 metronome click; misses are always
// visual-only.
export * from '../../shared/audio/context'
export * from './chime'
export * from './piano'
export * from './metronome'
export * from './playClock'
