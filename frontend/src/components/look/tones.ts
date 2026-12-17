// Flat tone tokens. The interface chrome is neutral; tone only survives on work
// indicators such as progress bars, where the accent is the one highlight.
// The classes are spelled out because Tailwind only ships the classes it can read.

export const TONE_NAMES = [
    'blue',
    'indigo',
    'violet',
    'fuchsia',
    'pink',
    'red',
    'orange',
    'lime',
    'green',
    'cyan',
    'sky',
    'graphite',
] as const

export type Tone = (typeof TONE_NAMES)[number]

const SIGNAL = 'bg-[#1ed760]'

export const TONE_GRADIENT: Record<Tone, string> = {
    blue: SIGNAL,
    indigo: SIGNAL,
    violet: SIGNAL,
    fuchsia: SIGNAL,
    pink: SIGNAL,
    red: SIGNAL,
    orange: SIGNAL,
    lime: SIGNAL,
    green: SIGNAL,
    cyan: SIGNAL,
    sky: SIGNAL,
    graphite: 'bg-[#7a8088]',
}

export const TONE_TEXT: Record<Tone, string> = {
    blue: 'text-[#1ed760]',
    indigo: 'text-[#1ed760]',
    violet: 'text-[#1ed760]',
    fuchsia: 'text-[#1ed760]',
    pink: 'text-[#1ed760]',
    red: 'text-[#1ed760]',
    orange: 'text-[#1ed760]',
    lime: 'text-[#1ed760]',
    green: 'text-[#1ed760]',
    cyan: 'text-[#1ed760]',
    sky: 'text-[#1ed760]',
    graphite: 'text-ink-3',
}

export const TONE_RGB: Record<Tone, string> = {
    blue: '30 215 96',
    indigo: '30 215 96',
    violet: '30 215 96',
    fuchsia: '30 215 96',
    pink: '30 215 96',
    red: '30 215 96',
    orange: '30 215 96',
    lime: '30 215 96',
    green: '30 215 96',
    cyan: '30 215 96',
    sky: '30 215 96',
    graphite: '122 128 136',
}
