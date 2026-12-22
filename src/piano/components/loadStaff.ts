// The staff's chunk: VexFlow with its music font. The Stage fetches it on
// entry, before the first prompt needs it — should another window switch app
// versions meanwhile, this version's file is gone (DESIGN.md §5).
export const loadStaff = () => import('./StaffView')
