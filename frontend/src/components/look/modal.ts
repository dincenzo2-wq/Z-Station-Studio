// Shared dialog chrome. Modals are graphite surfaces with hairline dividers;
// signal green is kept for the one primary action, switches and status dots.
export const MODAL_BASE = {
    base: 'bg-surface border border-white/[0.08] rounded-2xl text-foreground',
    header: 'border-b border-white/[0.08] py-3.5',
    footer: 'border-t border-white/[0.08] py-3',
} as const

export const MODAL_TITLE = 'text-base font-semibold leading-tight text-ink'
export const MODAL_SUBTITLE = 'text-xs font-normal leading-snug text-ink-2 mt-0.5'
export const MODAL_CARD = 'rounded-xl bg-white/[0.03] border border-white/[0.06]'
export const MODAL_INSET = 'rounded-xl bg-canvas border border-white/[0.06]'
export const MODAL_PRIMARY_BTN =
    'h-8 bg-[#1ed760] text-[#04140a] text-xs font-semibold hover:bg-[#3ae278] transition-colors'
export const MODAL_NEUTRAL_BTN =
    'h-8 bg-white/[0.06] text-ink hover:bg-white/[0.10] text-xs font-medium border border-white/[0.08] transition-colors'
export const MODAL_ICON_BTN = 'size-8 min-w-8 rounded-lg text-ink-3 hover:text-ink hover:bg-white/[0.06]'
