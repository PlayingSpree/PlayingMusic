// The app-wide melodies storage; the Zustand stores build on it. Its days
// count towards the shared goal. Importing the app store first also lets it
// take over the note volume a save from before 1.3.0 holds, which loading that
// save here drops.

import { registerDays } from '../../shared/appStore'
import { localStorageKV } from '../../shared/kv'
import { AppStorage } from './appStorage'

export const appStorage = new AppStorage(localStorageKV)

registerDays('melodies', () => appStorage.state.dailyRecords)
