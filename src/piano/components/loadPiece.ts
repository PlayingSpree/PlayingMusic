// The score library's chunk, 1.5 MB of it, fetched when the Pieces tab is opened.
// Offline it comes from the service worker's cache, as everything does (DESIGN.md
// §5).
export const loadEngraver = () => import('./engrave')
export const loadPieceSheet = () => import('./PieceSheet')
