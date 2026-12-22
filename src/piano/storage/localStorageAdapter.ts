// The app-wide piano storage; the Zustand stores build their memory adapters
// on it. Its days count towards the shared goal.

import { registerDays } from '../../shared/appStore'
import { localStorageKV } from '../../shared/kv'
import { AppStorage } from './appStorage'

export const appStorage = new AppStorage(localStorageKV)

registerDays('piano', () => appStorage.state.dailyRecords)
