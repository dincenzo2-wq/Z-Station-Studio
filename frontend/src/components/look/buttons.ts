import type { Tone } from './tones'

/** The one primary action on a surface. Signal green is the only fill. */
export function toneButton(_tone: Tone): string {
    return 'bg-[#1ed760] text-[#04140a] font-semibold hover:bg-[#3ae278] transition-colors'
}
