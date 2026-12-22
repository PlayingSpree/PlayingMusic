// The app-wide melodies storage; the Zustand stores build on it. Its days
// count towards the shared goal.

import { registerDays } from '../../shared/appStore'
import { localStorageKV } from '../../shared/kv'
import { AppStorage } from './appStorage'

export const appStorage = new AppStorage(localStorageKV)

registerDays('melodies', () => appStorage.state.dailyRecords)
