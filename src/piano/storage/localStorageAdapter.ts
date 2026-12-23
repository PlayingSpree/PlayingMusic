// The app-wide piano storage; the Zustand stores build their memory adapters
// on it. Its days count towards the shared goal.

import { registerDays } from '../../shared/appStore'
import { indexedDBFiles } from '../../shared/fileStore'
import { localStorageKV } from '../../shared/kv'
import { AppStorage } from './appStorage'
import { PiecesStorage } from './pieces'

export const appStorage = new AppStorage(localStorageKV)
export const piecesStorage = new PiecesStorage(localStorageKV)
export const pieceFiles = indexedDBFiles('pieces')

registerDays('piano', () => appStorage.state.dailyRecords)
