import type { MediaType } from '../../lib/types'

// Asset palette: the four signature hues from the reference palette.
// They live on asset marks only (folder tiles, type dots, row control tints,
// placeholder tiles, waveform ink) — never on the graphite chrome.
//
// The classes are spelled out because Tailwind only ships the classes it can read.

export type AssetTone = 'magenta' | 'violet' | 'orange' | 'coral'

export type ConcreteMediaType = Exclude<MediaType, 'all'>

export const ASSET_TONE_OF_MEDIA: Record<ConcreteMediaType, AssetTone> = {
    audio: 'magenta',
    video: 'violet',
    image: 'orange',
    design: 'coral',
}

const TILE_SHINE = 'shadow-[inset_0_1px_0_rgb(255_255_255/0.30),inset_0_0_0_1px_rgb(255_255_255/0.10)] text-white'

/** Full gradient tile behind a white glyph. */
export const ASSET_TILE: Record<AssetTone, string> = {
    magenta: `bg-[linear-gradient(135deg,#d946ef_0%,#9a1fd6_100%)] ${TILE_SHINE}`,
    violet: `bg-[linear-gradient(135deg,#7c63ff_0%,#5335ee_100%)] ${TILE_SHINE}`,
    orange: `bg-[linear-gradient(135deg,#e0751a_0%,#c94a0a_100%)] ${TILE_SHINE}`,
    coral: `bg-[linear-gradient(135deg,#ef4f64_0%,#cf2743_100%)] ${TILE_SHINE}`,
}

/** Small solid dot for filter chips and legends. */
export const ASSET_DOT: Record<AssetTone, string> = {
    magenta: 'bg-[#d946ef]',
    violet: 'bg-[#7c5cff]',
    orange: 'bg-[#ff8a3d]',
    coral: 'bg-[#ff5c6c]',
}

/** Quiet tint for row-level controls so a long media list does not shout. */
export const ASSET_TINT: Record<AssetTone, string> = {
    magenta: 'bg-[#d946ef]/15 text-[#e879f9] hover:bg-[#d946ef]/25',
    violet: 'bg-[#7c5cff]/18 text-[#a795ff] hover:bg-[#7c5cff]/28',
    orange: 'bg-[#e0751a]/18 text-[#ffad66] hover:bg-[#e0751a]/28',
    coral: 'bg-[#ef4f64]/16 text-[#ff8d9b] hover:bg-[#ef4f64]/26',
}

/** Ink for canvas-drawn marks such as the waveform. */
export const ASSET_INK: Record<AssetTone, string> = {
    magenta: '#d946ef',
    violet: '#8b78ff',
    orange: '#f08a24',
    coral: '#f0566a',
}

export function assetToneOfMedia(mediaType: ConcreteMediaType): AssetTone {
    return ASSET_TONE_OF_MEDIA[mediaType] ?? 'violet'
}

const HASH_ORDER: AssetTone[] = ['violet', 'magenta', 'orange', 'coral']

function hashString(value: string): number {
    let h = 2166136261
    for (let i = 0; i < value.length; i++) {
        h ^= value.charCodeAt(i)
        h = Math.imul(h, 16777619)
    }
    return h >>> 0
}

/**
 * Folder hue follows what the folder holds (by its name) and falls back to a
 * stable hash of the bin id. Nothing is saved per folder, so adding, renaming
 * or deleting bins never leaves stale colour config behind.
 */
export function assetToneOfBin(bin: { id: string; name: string }): AssetTone {
    const n = bin.name.toLowerCase()
    // Audio first: "Sound FX", "Music", "SFX", "Nhạc"...
    if (/(audio|sound|sfx|music|nhạc|nhac|whoosh|ambient|foley)/.test(n)) return 'magenta'
    // Design / motion templates.
    if (/(motion|transition|mogrt|preset|template|design|burn)/.test(n)) return 'coral'
    // Stills, graphics, fonts, footage packs.
    if (/(graphic|font|image|photo|texture|stock|ảnh|anh)/.test(n)) return 'orange'
    // Video effects and overlays.
    if (/(video|film|footage|overlay|vfx|fx|cinema|clip)/.test(n)) return 'violet'
    return HASH_ORDER[hashString(bin.id || bin.name) % HASH_ORDER.length]
}
