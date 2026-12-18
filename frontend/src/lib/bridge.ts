import type {
    AppState,
    BinNode,
    BreadcrumbSegment,
    DownloaderState,
    MediaItem,
    PlayerState,
    QueryParams,
    QueryResult,
    UpdateCheckDto,
} from './types'

interface WebView2Bridge {
    postMessage: (message: unknown) => void
    postMessageWithAdditionalObjects?: (message: unknown, additionalObjects: unknown[]) => void
    addEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void
    removeEventListener: (type: 'message', listener: (ev: { data: unknown }) => void) => void
}

declare global {
    interface Window {
        chrome?: {
            webview?: WebView2Bridge
        }
    }
}

export const isWebView2 = (): boolean => Boolean(window.chrome?.webview)

type PendingCall = {
    resolve: (value: unknown) => void
    reject: (reason: Error) => void
}

type EventCallback = (payload: unknown) => void

const pending = new Map<string, PendingCall>()
const listeners = new Map<string, Set<EventCallback>>()
let callCounter = 0
let bridgeInitialized = false

function ensureListenerAttached() {
    if (bridgeInitialized || !window.chrome?.webview) return
    bridgeInitialized = true
    window.chrome.webview.addEventListener('message', (ev) => {
        const msg = ev.data as {
            id?: string
            ok?: boolean
            data?: unknown
            error?: string
            event?: string
            payload?: unknown
        }
        if (!msg || typeof msg !== 'object') return

        if (msg.id) {
            const p = pending.get(msg.id)
            if (!p) return
            pending.delete(msg.id)
            if (msg.ok) {
                p.resolve(msg.data)
            } else {
                p.reject(new Error(msg.error || 'Unknown bridge error'))
            }
            return
        }

        if (msg.event) {
            const set = listeners.get(msg.event)
            if (set) {
                for (const cb of set) {
                    cb(msg.payload)
                }
            }
        }
    })
}

export function onBridgeEvent<T = unknown>(
    eventName: string,
    cb: (payload: T) => void
): () => void {
    ensureListenerAttached()
    let set = listeners.get(eventName)
    if (!set) {
        set = new Set()
        listeners.set(eventName, set)
    }
    const wrapped = cb as EventCallback
    set.add(wrapped)
    return () => {
        set?.delete(wrapped)
    }
}

function emitMockEvent(eventName: string, payload: unknown) {
    const set = listeners.get(eventName)
    if (!set) return
    for (const cb of set) cb(payload)
}

export function postExternalDrop(files: FileList, targetBinId: string | null): boolean {
    if (!window.chrome?.webview?.postMessageWithAdditionalObjects) return false
    window.chrome.webview.postMessageWithAdditionalObjects(
        { type: 'externalDrop', targetBinId },
        Array.from(files)
    )
    return true
}

// ---------------------------------------------------------------------------
// Realistic Browser-Mode Mock Backend (used outside WebView2, e.g. Vite preview)
// ---------------------------------------------------------------------------
function makeMockPeaks(seed: number, len = 140): number[] {
    const peaks: number[] = []
    for (let i = 0; i < len; i++) {
        const env = Math.sin((i / len) * Math.PI)
        const v = Math.abs(Math.sin(i * 0.37 + seed) * Math.cos(i * 0.13 + seed * 2))
        peaks.push(Math.min(1, Math.max(0.08, v * 0.85 * (0.35 + env * 0.65) + 0.08)))
    }
    return peaks
}

function makeMockSvgThumb(title: string, c1: string, c2: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><circle cx="160" cy="86" r="28" fill="rgba(255,255,255,0.16)"/><text x="160" y="148" font-family="system-ui,sans-serif" font-size="13" font-weight="600" fill="rgba(255,255,255,0.9)" text-anchor="middle">${title}</text></svg>`
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

const mockBins: BinNode[] = [
    {
        id: 'bin_vfx',
        name: '01_Video FX & Overlays',
        parentId: null,
        linkedPath: 'H:\\Media\\01_Video FX',
        autoSync: true,
        isOpen: false,
        directCount: 2,
        totalCount: 3,
        children: [
            {
                id: 'bin_lut',
                name: 'Film Grain & Burns',
                parentId: 'bin_vfx',
                linkedPath: 'H:\\Media\\01_Video FX\\Film Burns',
                autoSync: true,
                isOpen: false,
                directCount: 1,
                totalCount: 1,
                children: [],
            },
        ],
    },
    {
        id: 'bin_trans',
        name: '02_Transitions & Motion Presets',
        parentId: null,
        linkedPath: null,
        autoSync: false,
        isOpen: false,
        directCount: 2,
        totalCount: 2,
        children: [],
    },
    {
        id: 'bin_sfx',
        name: '05_Audio & Sound FX',
        parentId: null,
        linkedPath: 'H:\\Media\\05_Audio & Sound FX',
        autoSync: true,
        isOpen: true,
        directCount: 3,
        totalCount: 9,
        children: [
            {
                id: 'bin_whoosh',
                name: '[4000+ Transition] Sound FX',
                parentId: 'bin_sfx',
                linkedPath: 'H:\\Media\\05_Audio\\Whoosh',
                autoSync: true,
                isOpen: false,
                directCount: 3,
                totalCount: 3,
                children: [],
            },
            {
                id: 'bin_music',
                name: 'Music',
                parentId: 'bin_sfx',
                linkedPath: 'H:\\Media\\05_Audio\\Music',
                autoSync: true,
                isOpen: false,
                directCount: 3,
                totalCount: 3,
                children: [],
            },
        ],
    },
    {
        id: 'bin_gfx',
        name: '06_Graphics, Fonts & Footages',
        parentId: null,
        linkedPath: 'H:\\Media\\06_Graphics',
        autoSync: true,
        isOpen: false,
        directCount: 4,
        totalCount: 4,
        children: [],
    },
]

const mockItems: (MediaItem & { binId: string })[] = [
    {
        binId: 'bin_sfx',
        filePath: 'H:\\Media\\05_Audio\\Cinematic_Sub_Boom_Impact.wav',
        fileName: 'Cinematic_Sub_Boom_Impact.wav',
        baseName: 'Cinematic_Sub_Boom_Impact',
        relativePath: '05_Audio/Cinematic_Sub_Boom_Impact.wav',
        extension: 'WAV',
        folderName: '05_Audio & Sound FX',
        fileSize: 4820120,
        fileSizeText: '4.6 MB',
        createdDate: '2026-11-10T09:12:00Z',
        createdDateText: '10/11/2026 09:12',
        duration: 4.8,
        durationText: '00:04.8',
        mediaType: 'audio',
        resolutionBadge: 'WAV • 48kHz',
        isCloudOnly: false,
        tags: ['Cinematic', 'Impact'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_whoosh',
        filePath: 'H:\\Media\\05_Audio\\Whoosh\\Fast_Air_Whoosh_01.wav',
        fileName: 'Fast_Air_Whoosh_01.wav',
        baseName: 'Fast_Air_Whoosh_01',
        relativePath: '05_Audio/Whoosh/Fast_Air_Whoosh_01.wav',
        extension: 'WAV',
        folderName: '[4000+ Transition] Sound FX',
        fileSize: 1240500,
        fileSizeText: '1.2 MB',
        createdDate: '2026-11-12T14:20:00Z',
        createdDateText: '12/11/2026 14:20',
        duration: 1.9,
        durationText: '00:01.9',
        mediaType: 'audio',
        resolutionBadge: 'WAV',
        isCloudOnly: false,
        tags: ['Whoosh', 'Transition'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_whoosh',
        filePath: 'H:\\Media\\05_Audio\\Whoosh\\Riser_Tension_Sweep_04.mp3',
        fileName: 'Riser_Tension_Sweep_04.mp3',
        baseName: 'Riser_Tension_Sweep_04',
        relativePath: '05_Audio/Whoosh/Riser_Tension_Sweep_04.mp3',
        extension: 'MP3',
        folderName: '[4000+ Transition] Sound FX',
        fileSize: 2150400,
        fileSizeText: '2.1 MB',
        createdDate: '2026-11-14T11:05:00Z',
        createdDateText: '14/11/2026 11:05',
        duration: 6.4,
        durationText: '00:06.4',
        mediaType: 'audio',
        resolutionBadge: 'MP3',
        isCloudOnly: false,
        tags: ['Cinematic', 'Riser'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_whoosh',
        filePath: 'H:\\Media\\05_Audio\\Whoosh\\Glitch_Data_Blip_09.wav',
        fileName: 'Glitch_Data_Blip_09.wav',
        baseName: 'Glitch_Data_Blip_09',
        relativePath: '05_Audio/Whoosh/Glitch_Data_Blip_09.wav',
        extension: 'WAV',
        folderName: '[4000+ Transition] Sound FX',
        fileSize: 640200,
        fileSizeText: '625 KB',
        createdDate: '2026-11-18T16:40:00Z',
        createdDateText: '18/11/2026 16:40',
        duration: 0.9,
        durationText: '00:00.9',
        mediaType: 'audio',
        resolutionBadge: 'WAV',
        isCloudOnly: false,
        tags: ['SFX', 'UI'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_music',
        filePath: 'H:\\Media\\05_Audio\\Music\\Youth_Horizon_Ambient_Piano.mp3',
        fileName: 'Youth_Horizon_Ambient_Piano.mp3',
        baseName: 'Youth_Horizon_Ambient_Piano',
        relativePath: '05_Audio/Music/Youth_Horizon_Ambient_Piano.mp3',
        extension: 'MP3',
        folderName: 'Music',
        fileSize: 7820100,
        fileSizeText: '7.5 MB',
        createdDate: '2026-11-20T08:00:00Z',
        createdDateText: '20/11/2026 08:00',
        duration: 142.5,
        durationText: '02:22.5',
        mediaType: 'audio',
        resolutionBadge: 'MP3',
        isCloudOnly: false,
        tags: ['Nhạc Nhẹ', 'Du Lịch/ Thanh Xuân', 'Nhạc Không Lời'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_music',
        filePath: 'H:\\Media\\05_Audio\\Music\\Neon_Pulse_Festival_EDM.wav',
        fileName: 'Neon_Pulse_Festival_EDM.wav',
        baseName: 'Neon_Pulse_Festival_EDM',
        relativePath: '05_Audio/Music/Neon_Pulse_Festival_EDM.wav',
        extension: 'WAV',
        folderName: 'Music',
        fileSize: 28400100,
        fileSizeText: '27.1 MB',
        createdDate: '2026-11-21T19:15:00Z',
        createdDateText: '21/11/2026 19:15',
        duration: 168.0,
        durationText: '02:48.0',
        mediaType: 'audio',
        resolutionBadge: 'WAV',
        isCloudOnly: false,
        tags: ['EDM', 'Nhạc Mỹ'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_music',
        filePath: 'H:\\Media\\05_Audio\\Music\\Warm_Family_Acoustic_Guitar.mp3',
        fileName: 'Warm_Family_Acoustic_Guitar.mp3',
        baseName: 'Warm_Family_Acoustic_Guitar',
        relativePath: '05_Audio/Music/Warm_Family_Acoustic_Guitar.mp3',
        extension: 'MP3',
        folderName: 'Music',
        fileSize: 5412000,
        fileSizeText: '5.2 MB',
        createdDate: '2026-11-22T10:30:00Z',
        createdDateText: '22/11/2026 10:30',
        duration: 118.2,
        durationText: '01:58.2',
        mediaType: 'audio',
        resolutionBadge: 'MP3',
        isCloudOnly: false,
        tags: ['Gia Đình', 'Nhạc Nhẹ'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_sfx',
        filePath: 'H:\\Media\\05_Audio\\Footsteps_Concrete_Fast.wav',
        fileName: 'Footsteps_Concrete_Fast.wav',
        baseName: 'Footsteps_Concrete_Fast',
        relativePath: '05_Audio/Footsteps_Concrete_Fast.wav',
        extension: 'WAV',
        folderName: '05_Audio & Sound FX',
        fileSize: 2340000,
        fileSizeText: '2.2 MB',
        createdDate: '2026-11-23T15:10:00Z',
        createdDateText: '23/11/2026 15:10',
        duration: 8.2,
        durationText: '00:08.2',
        mediaType: 'audio',
        resolutionBadge: 'WAV',
        isCloudOnly: false,
        tags: ['SFX'],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_sfx',
        filePath: 'H:\\Media\\05_Audio\\Camera_Shutter_Burst.ogg',
        fileName: 'Camera_Shutter_Burst.ogg',
        baseName: 'Camera_Shutter_Burst',
        relativePath: '05_Audio/Camera_Shutter_Burst.ogg',
        extension: 'OGG',
        folderName: '05_Audio & Sound FX',
        fileSize: 410000,
        fileSizeText: '400 KB',
        createdDate: '2026-11-25T11:22:00Z',
        createdDateText: '25/11/2026 11:22',
        duration: 1.4,
        durationText: '00:01.4',
        mediaType: 'audio',
        resolutionBadge: 'OGG',
        isCloudOnly: false,
        tags: [],
        hasThumb: false,
        hasStrip: false,
    },
    {
        binId: 'bin_vfx',
        filePath: 'H:\\Media\\01_Video FX\\Anamorphic_Lens_Flare_4K.mp4',
        fileName: 'Anamorphic_Lens_Flare_4K.mp4',
        baseName: 'Anamorphic_Lens_Flare_4K',
        relativePath: '01_Video FX/Anamorphic_Lens_Flare_4K.mp4',
        extension: 'MP4',
        folderName: '01_Video FX & Overlays',
        fileSize: 42150000,
        fileSizeText: '40.2 MB',
        createdDate: '2026-12-01T13:00:00Z',
        createdDateText: '01/12/2026 13:00',
        duration: 10.0,
        durationText: '00:10.0',
        mediaType: 'video',
        resolutionBadge: '4K • MP4',
        isCloudOnly: false,
        tags: ['Cinematic'],
        thumbUrl: makeMockSvgThumb('4K Lens Flare', '#0EA5E9', '#1E3A8A'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_vfx',
        filePath: 'H:\\Media\\01_Video FX\\Dust_Particles_Bokeh_Loop.mov',
        fileName: 'Dust_Particles_Bokeh_Loop.mov',
        baseName: 'Dust_Particles_Bokeh_Loop',
        relativePath: '01_Video FX/Dust_Particles_Bokeh_Loop.mov',
        extension: 'MOV',
        folderName: '01_Video FX & Overlays',
        fileSize: 64100000,
        fileSizeText: '61.1 MB',
        createdDate: '2026-12-02T17:45:00Z',
        createdDateText: '02/12/2026 17:45',
        duration: 15.0,
        durationText: '00:15.0',
        mediaType: 'video',
        resolutionBadge: '4K • MOV',
        isCloudOnly: false,
        tags: ['Cinematic'],
        thumbUrl: makeMockSvgThumb('Dust Bokeh 4K', '#6366F1', '#312E81'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_lut',
        filePath: 'H:\\Media\\01_Video FX\\Film Burns\\16mm_Kodak_Film_Burn_03.mp4',
        fileName: '16mm_Kodak_Film_Burn_03.mp4',
        baseName: '16mm_Kodak_Film_Burn_03',
        relativePath: '01_Video FX/Film Burns/16mm_Kodak_Film_Burn_03.mp4',
        extension: 'MP4',
        folderName: 'Film Grain & Burns',
        fileSize: 18400000,
        fileSizeText: '17.5 MB',
        createdDate: '2026-12-03T10:15:00Z',
        createdDateText: '03/12/2026 10:15',
        duration: 5.5,
        durationText: '00:05.5',
        mediaType: 'video',
        resolutionBadge: '1080p • MP4',
        isCloudOnly: false,
        tags: ['Transition'],
        thumbUrl: makeMockSvgThumb('Kodak Film Burn', '#F97316', '#9A3412'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_trans',
        filePath: 'H:\\Media\\02_Transitions\\Speed_Whip_Pan_Preset.drfx',
        fileName: 'Speed_Whip_Pan_Preset.drfx',
        baseName: 'Speed_Whip_Pan_Preset',
        relativePath: '02_Transitions/Speed_Whip_Pan_Preset.drfx',
        extension: 'DRFX',
        folderName: '02_Transitions & Motion Presets',
        fileSize: 3200000,
        fileSizeText: '3.1 MB',
        createdDate: '2026-12-04T09:00:00Z',
        createdDateText: '04/12/2026 09:00',
        duration: 0,
        durationText: 'DESIGN',
        mediaType: 'design',
        resolutionBadge: 'DRFX',
        isCloudOnly: false,
        tags: ['Transition'],
        thumbUrl: makeMockSvgThumb('DaVinci DRFX', '#8B5CF6', '#4C1D95'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_trans',
        filePath: 'H:\\Media\\02_Transitions\\Ink_Matte_Reveal_4K.mp4',
        fileName: 'Ink_Matte_Reveal_4K.mp4',
        baseName: 'Ink_Matte_Reveal_4K',
        relativePath: '02_Transitions/Ink_Matte_Reveal_4K.mp4',
        extension: 'MP4',
        folderName: '02_Transitions & Motion Presets',
        fileSize: 22000000,
        fileSizeText: '21.0 MB',
        createdDate: '2026-12-04T12:15:00Z',
        createdDateText: '04/12/2026 12:15',
        duration: 4.0,
        durationText: '00:04.0',
        mediaType: 'video',
        resolutionBadge: '4K • MP4',
        isCloudOnly: false,
        tags: ['Transition'],
        thumbUrl: makeMockSvgThumb('Ink Matte 4K', '#06B6D4', '#164E63'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_gfx',
        filePath: 'H:\\Media\\06_Graphics\\Lotus_Wedding_Logo_Dark.png',
        fileName: 'Lotus_Wedding_Logo_Dark.png',
        baseName: 'Lotus_Wedding_Logo_Dark',
        relativePath: '06_Graphics/Lotus_Wedding_Logo_Dark.png',
        extension: 'PNG',
        folderName: '06_Graphics, Fonts & Footages',
        fileSize: 185000,
        fileSizeText: '181 KB',
        createdDate: '2026-12-05T16:00:00Z',
        createdDateText: '05/12/2026 16:00',
        duration: 0,
        durationText: 'IMAGE',
        mediaType: 'image',
        resolutionBadge: '2048×1080 • PNG',
        isCloudOnly: false,
        tags: [],
        thumbUrl: makeMockSvgThumb('Lotus Logo PNG', '#10B981', '#064E3B'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_gfx',
        filePath: 'H:\\Media\\06_Graphics\\Title_LowerThird_Template.psd',
        fileName: 'Title_LowerThird_Template.psd',
        baseName: 'Title_LowerThird_Template',
        relativePath: '06_Graphics/Title_LowerThird_Template.psd',
        extension: 'PSD',
        folderName: '06_Graphics, Fonts & Footages',
        fileSize: 14500000,
        fileSizeText: '13.8 MB',
        createdDate: '2026-12-06T08:30:00Z',
        createdDateText: '06/12/2026 08:30',
        duration: 0,
        durationText: 'DESIGN',
        mediaType: 'design',
        resolutionBadge: '3840×2160 • PSD',
        isCloudOnly: false,
        tags: ['Cinematic'],
        thumbUrl: makeMockSvgThumb('Lower Third PSD', '#EC4899', '#831843'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_gfx',
        filePath: 'H:\\Media\\06_Graphics\\Texture_Paper_Grain_Overlay.jpg',
        fileName: 'Texture_Paper_Grain_Overlay.jpg',
        baseName: 'Texture_Paper_Grain_Overlay',
        relativePath: '06_Graphics/Texture_Paper_Grain_Overlay.jpg',
        extension: 'JPG',
        folderName: '06_Graphics, Fonts & Footages',
        fileSize: 3120000,
        fileSizeText: '3.0 MB',
        createdDate: '2026-12-07T11:45:00Z',
        createdDateText: '07/12/2026 11:45',
        duration: 0,
        durationText: 'IMAGE',
        mediaType: 'image',
        resolutionBadge: '4096×2160 • JPG',
        isCloudOnly: false,
        tags: [],
        thumbUrl: makeMockSvgThumb('Paper Texture JPG', '#F59E0B', '#78350F'),
        hasThumb: true,
        hasStrip: false,
    },
    {
        binId: 'bin_gfx',
        filePath: 'H:\\Media\\06_Graphics\\Saigon_Flycam_Sunset_4K.mp4',
        fileName: 'Saigon_Flycam_Sunset_4K.mp4',
        baseName: 'Saigon_Flycam_Sunset_4K',
        relativePath: '06_Graphics/Saigon_Flycam_Sunset_4K.mp4',
        extension: 'MP4',
        folderName: '06_Graphics, Fonts & Footages',
        fileSize: 95400000,
        fileSizeText: '91.0 MB',
        createdDate: '2026-12-08T18:10:00Z',
        createdDateText: '08/12/2026 18:10',
        duration: 24.0,
        durationText: '00:24.0',
        mediaType: 'video',
        resolutionBadge: '4K • MP4',
        isCloudOnly: false,
        tags: ['Du Lịch/ Thanh Xuân', 'Cinematic'],
        thumbUrl: makeMockSvgThumb('Saigon Flycam 4K', '#0284C7', '#0F172A'),
        hasThumb: true,
        hasStrip: false,
    },
]

let mockPlayer: PlayerState = {
    filePath: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    peaks: null,
    inSec: 0,
    outSec: 0,
}
let mockTimer: number | null = null
let mockAlwaysOnTop = true
let mockAutoPreview = true
let mockVolume = 1
let mockMuted = false
let mockLooping = false
let mockSettingsSaveDelaySeconds = 2

function collectBinIds(node: BinNode, out: Set<string>) {
    out.add(node.id)
    for (const c of node.children) collectBinIds(c, out)
}

function findBin(nodes: BinNode[], id: string): BinNode | null {
    for (const n of nodes) {
        if (n.id === id) return n
        const hit = findBin(n.children, id)
        if (hit) return hit
    }
    return null
}

function findBinPath(nodes: BinNode[], id: string, trail: BreadcrumbSegment[] = []): BreadcrumbSegment[] | null {
    for (const n of nodes) {
        const next = [...trail, { id: n.id, name: n.name }]
        if (n.id === id) return next
        const hit = findBinPath(n.children, id, next)
        if (hit) return hit
    }
    return null
}

function buildMockAppState(): AppState {
    const tagMap = new Map<string, number>()
    let untagged = 0
    for (const item of mockItems) {
        if (item.tags.length === 0) untagged++
        for (const t of item.tags) {
            tagMap.set(t, (tagMap.get(t) ?? 0) + 1)
        }
    }
    return {
        version: '3.0.0',
        alwaysOnTop: mockAlwaysOnTop,
        autoPreview: mockAutoPreview,
        volume: mockVolume,
        isMuted: mockMuted,
        isLooping: mockLooping,
        settingsSaveDelaySeconds: mockSettingsSaveDelaySeconds,
        cacheSizeText: '22.7 MB',
        hasUpdateAvailable: false,
        totalFiles: mockItems.length,
        untaggedCount: untagged,
        allTags: Array.from(tagMap.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([name, count]) => ({ name, count })),
        bins: structuredClone(mockBins),
    }
}

function runMockQuery(q: QueryParams): QueryResult {
    let scoped = mockItems.slice()
    let subfolders: BinNode[] = []
    let breadcrumb: BreadcrumbSegment[] = [{ id: null, name: 'Thư viện gốc' }]

    if (q.folderId) {
        const target = findBin(mockBins, q.folderId)
        if (target) {
            subfolders = structuredClone(target.children)
            const trail = findBinPath(mockBins, q.folderId)
            if (trail) breadcrumb = [...breadcrumb, ...trail]
            if (q.includeSubfolders || target.directCount === 0) {
                const ids = new Set<string>()
                collectBinIds(target, ids)
                scoped = scoped.filter((i) => ids.has(i.binId))
            } else {
                scoped = scoped.filter((i) => i.binId === q.folderId)
            }
        }
    } else if (!q.search && q.tags.length === 0 && !q.untaggedOnly && q.mediaType === 'all') {
        subfolders = structuredClone(mockBins)
    }

    const totalCount = scoped.length
    if (q.mediaType !== 'all') {
        scoped = scoped.filter((i) => i.mediaType === q.mediaType)
    }
    if (q.untaggedOnly) {
        scoped = scoped.filter((i) => i.tags.length === 0)
    } else if (q.tags.length > 0) {
        scoped = scoped.filter((i) =>
            q.tagLogicAnd
                ? q.tags.every((t) => i.tags.includes(t))
                : q.tags.some((t) => i.tags.includes(t))
        )
    }
    if (q.search.trim()) {
        const terms = q.search.trim().toLowerCase().split(/\s+/)
        scoped = scoped.filter((i) => {
            const hay = `${i.fileName} ${i.folderName} ${i.tags.join(' ')}`.toLowerCase()
            return terms.every((t) => hay.includes(t))
        })
    }

    scoped.sort((a, b) => {
        let cmp = 0
        switch (q.sortBy) {
            case 'folder':
                cmp = a.folderName.localeCompare(b.folderName)
                break
            case 'created':
                cmp = a.createdDate.localeCompare(b.createdDate)
                break
            case 'duration':
                cmp = a.duration - b.duration
                break
            case 'format':
                cmp = a.extension.localeCompare(b.extension)
                break
            case 'size':
                cmp = a.fileSize - b.fileSize
                break
            default:
                cmp = a.fileName.localeCompare(b.fileName)
                break
        }
        return q.sortDesc ? -cmp : cmp
    })

    return {
        items: scoped,
        subfolders,
        totalCount,
        filteredCount: scoped.length,
        untaggedCount: mockItems.filter((i) => i.tags.length === 0).length,
        breadcrumb,
    }
}

function stopMockTimer() {
    if (mockTimer !== null) {
        window.clearInterval(mockTimer)
        mockTimer = null
    }
}

function startMockTimer() {
    stopMockTimer()
    mockTimer = window.setInterval(() => {
        if (!mockPlayer.isPlaying || mockPlayer.duration <= 0) return
        mockPlayer.currentTime += 0.05
        const end = mockPlayer.outSec > mockPlayer.inSec ? mockPlayer.outSec : mockPlayer.duration
        if (mockPlayer.currentTime >= end) {
            if (mockLooping) {
                mockPlayer.currentTime = mockPlayer.inSec > 0 ? mockPlayer.inSec : 0
            } else {
                mockPlayer.isPlaying = false
                mockPlayer.currentTime = mockPlayer.inSec > 0 ? mockPlayer.inSec : 0
                stopMockTimer()
                emitMockEvent('player:stopped', {})
                return
            }
        }
        emitMockEvent('player:position', {
            currentTime: mockPlayer.currentTime,
            duration: mockPlayer.duration,
        })
    }, 50)
}

async function handleMockInvoke(method: string, params?: Record<string, unknown>): Promise<unknown> {
    switch (method) {
        case 'app:init': {
            const q: QueryParams = {
                folderId: null,
                includeSubfolders: false,
                search: '',
                tags: [],
                untaggedOnly: false,
                tagLogicAnd: true,
                mediaType: 'all',
                sortBy: 'name',
                sortDesc: false,
            }
            return {
                appState: buildMockAppState(),
                queryResult: runMockQuery(q),
                playerState: mockPlayer,
            }
        }
        case 'app:setAlwaysOnTop':
            mockAlwaysOnTop = Boolean(params?.value)
            return { alwaysOnTop: mockAlwaysOnTop }
        case 'app:setAutoPreview':
            mockAutoPreview = Boolean(params?.value)
            return { autoPreview: mockAutoPreview }
        case 'app:setSettingsSaveDelay': {
            const raw = Number(params?.seconds)
            mockSettingsSaveDelaySeconds = Number.isFinite(raw)
                ? Math.max(0, Math.min(120, Math.round(raw)))
                : mockSettingsSaveDelaySeconds
            return { settingsSaveDelaySeconds: mockSettingsSaveDelaySeconds }
        }
        case 'app:rescan':
        case 'app:refreshView': {
            const q = (params?.query as QueryParams) ?? {
                folderId: null,
                includeSubfolders: false,
                search: '',
                tags: [],
                untaggedOnly: false,
                tagLogicAnd: true,
                mediaType: 'all',
                sortBy: 'name',
                sortDesc: false,
            }
            return {
                appState: buildMockAppState(),
                queryResult: runMockQuery(q),
            }
        }
        case 'library:query':
            return runMockQuery(params as unknown as QueryParams)
        case 'bin:create': {
            const id = `bin_${Date.now()}`
            const parentId = (params?.parentId as string | null) ?? null
            const name = (params?.name as string) || `Bin mới`
            const node: BinNode = {
                id,
                name,
                parentId,
                linkedPath: null,
                autoSync: false,
                isOpen: false,
                directCount: 0,
                totalCount: 0,
                children: [],
            }
            if (parentId) {
                const parent = findBin(mockBins, parentId)
                if (parent) {
                    parent.children.push(node)
                    parent.isOpen = true
                } else {
                    mockBins.push(node)
                }
            } else {
                mockBins.push(node)
            }
            return { appState: buildMockAppState(), createdId: id }
        }
        case 'bin:rename': {
            const target = findBin(mockBins, String(params?.id ?? ''))
            if (target && params?.name) target.name = String(params.name)
            return { appState: buildMockAppState() }
        }
        case 'bin:toggleOpen': {
            const target = findBin(mockBins, String(params?.id ?? ''))
            if (target) target.isOpen = Boolean(params?.isOpen)
            return { ok: true }
        }
        case 'bin:sync':
            return { appState: buildMockAppState(), addedFiles: 0, removedFiles: 0, newSubBins: 0 }
        case 'bin:importFolder':
        case 'bin:importFiles':
            return { cancelled: true }
        case 'media:delete': {
            const fps = new Set((params?.filePaths as string[]) ?? [])
            for (let i = mockItems.length - 1; i >= 0; i--) {
                if (fps.has(mockItems[i].filePath)) mockItems.splice(i, 1)
            }
            return { appState: buildMockAppState(), removedCount: fps.size }
        }
        case 'player:load': {
            const fp = String(params?.filePath ?? '')
            const autoPlay = Boolean(params?.autoPlay)
            const item = mockItems.find((i) => i.filePath === fp)
            const dur = item?.duration ?? 5
            const peaks = item?.mediaType === 'audio' || item?.mediaType === 'video' ? makeMockPeaks(fp.length) : null
            mockPlayer = {
                filePath: fp,
                isPlaying: autoPlay && dur > 0,
                currentTime: 0,
                duration: dur,
                peaks,
                inSec: 0,
                outSec: 0,
            }
            if (mockPlayer.isPlaying) startMockTimer()
            else stopMockTimer()
            return mockPlayer
        }
        case 'player:play':
            mockPlayer.isPlaying = true
            startMockTimer()
            return { ok: true }
        case 'player:pause':
            mockPlayer.isPlaying = false
            stopMockTimer()
            return { ok: true }
        case 'player:toggle':
            mockPlayer.isPlaying = !mockPlayer.isPlaying
            if (mockPlayer.isPlaying) startMockTimer()
            else stopMockTimer()
            return { isPlaying: mockPlayer.isPlaying }
        case 'player:seek':
            mockPlayer.currentTime = Number(params?.seconds ?? 0)
            emitMockEvent('player:position', {
                currentTime: mockPlayer.currentTime,
                duration: mockPlayer.duration,
            })
            return { ok: true }
        case 'player:setVolume':
            mockVolume = Number(params?.volume ?? 1)
            return { ok: true }
        case 'player:setMuted':
            mockMuted = Boolean(params?.muted)
            return { ok: true }
        case 'player:setLoop':
            mockLooping = Boolean(params?.looping)
            return { ok: true }
        case 'player:setSelection':
            mockPlayer.inSec = Number(params?.inSec ?? 0)
            mockPlayer.outSec = Number(params?.outSec ?? 0)
            return { ok: true }
        case 'drag:startFiles':
        case 'media:openLocation':
        case 'media:openExternal':
        case 'media:requestThumb':
        case 'media:requestStrip':
        case 'cache:openDir':
        case 'tagfile:openLocation':
        case 'tagfile:openBackupsDir':
            return { ok: true }
        case 'tagfile:stats':
            return {
                filePath: 'F:\\Business Dropbox\\Z-Station_Studio\\sfx-settings-sync.json',
                exists: true,
                fileSizeBytes: 184_320,
                fileSizeText: '180.0 KB',
                lastModifiedText: '09/12/2026 08:00',
                uniqueTagCount: buildMockAppState().allTags.length,
                taggedFileCount: mockItems.filter((i) => i.tags.length > 0).length,
                totalImportedFiles: mockItems.length,
                untaggedFileCount: mockItems.filter((i) => i.tags.length === 0).length,
                binCount: mockBins.length,
                backupFileCount: 6,
                backupDirectory: 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station\\TagBackups',
            }
        case 'tagfile:link':
            return {
                cancelled: false,
                success: true,
                message: 'Đã liên kết và nạp File Tag thành công.',
                appState: buildMockAppState(),
                stats: {
                    filePath: 'F:\\Business Dropbox\\Z-Station_Studio\\sfx-settings-sync.json',
                    exists: true,
                    fileSizeBytes: 184_320,
                    fileSizeText: '180.0 KB',
                    lastModifiedText: '09/12/2026 08:05',
                    uniqueTagCount: buildMockAppState().allTags.length,
                    taggedFileCount: mockItems.filter((i) => i.tags.length > 0).length,
                    totalImportedFiles: mockItems.length,
                    untaggedFileCount: mockItems.filter((i) => i.tags.length === 0).length,
                    binCount: mockBins.length,
                    backupFileCount: 7,
                    backupDirectory: 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station\\TagBackups',
                },
            }
        case 'tagfile:backup':
            return {
                cancelled: false,
                success: true,
                message: 'Đã sao lưu dữ liệu Tag & Bin an toàn.',
                backupPath: 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station\\TagBackups\\sfx-settings-backup.json',
                stats: {
                    filePath: 'F:\\Business Dropbox\\Z-Station_Studio\\sfx-settings-sync.json',
                    exists: true,
                    fileSizeBytes: 184_320,
                    fileSizeText: '180.0 KB',
                    lastModifiedText: '09/12/2026 08:05',
                    uniqueTagCount: buildMockAppState().allTags.length,
                    taggedFileCount: mockItems.filter((i) => i.tags.length > 0).length,
                    totalImportedFiles: mockItems.length,
                    untaggedFileCount: mockItems.filter((i) => i.tags.length === 0).length,
                    binCount: mockBins.length,
                    backupFileCount: 7,
                    backupDirectory: 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station\\TagBackups',
                },
            }
        case 'tagfile:optimize':
        case 'tagfile:syncNow':
            return {
                success: true,
                message:
                    method === 'tagfile:optimize'
                        ? 'Đã tối ưu hóa File Tag và Chỉ mục thành công!'
                        : 'Đã đồng bộ dữ liệu Tag & Bin mới nhất từ File Tag.',
                appState: buildMockAppState(),
                stats: {
                    filePath: 'F:\\Business Dropbox\\Z-Station_Studio\\sfx-settings-sync.json',
                    exists: true,
                    fileSizeBytes: 184_320,
                    fileSizeText: '180.0 KB',
                    lastModifiedText: '09/12/2026 08:05',
                    uniqueTagCount: buildMockAppState().allTags.length,
                    taggedFileCount: mockItems.filter((i) => i.tags.length > 0).length,
                    totalImportedFiles: mockItems.length,
                    untaggedFileCount: mockItems.filter((i) => i.tags.length === 0).length,
                    binCount: mockBins.length,
                    backupFileCount: 7,
                    backupDirectory: 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station\\TagBackups',
                },
            }
        case 'tags:assign': {
            const fps = new Set((params?.filePaths as string[]) ?? [])
            const tag = String(params?.tag ?? '').trim()
            const add = params?.add !== false
            const updatedItems: Array<{ filePath: string; tags: string[] }> = []
            if (tag) {
                for (const item of mockItems) {
                    if (!fps.has(item.filePath)) continue
                    if (add) {
                        if (!item.tags.includes(tag)) item.tags = [...item.tags, tag]
                    } else {
                        item.tags = item.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase())
                    }
                    updatedItems.push({ filePath: item.filePath, tags: item.tags })
                }
            }
            return { appState: buildMockAppState(), updatedItems }
        }
        case 'tags:create': {
            return { appState: buildMockAppState() }
        }
        case 'tags:rename': {
            const oldName = String(params?.oldName ?? '').trim()
            const newName = String(params?.newName ?? '').trim()
            if (oldName && newName) {
                for (const item of mockItems) {
                    item.tags = Array.from(
                        new Set(
                            item.tags.map((t) =>
                                t.toLowerCase() === oldName.toLowerCase() ? newName : t
                            )
                        )
                    )
                }
            }
            return { appState: buildMockAppState() }
        }
        case 'tags:delete': {
            const name = String(params?.name ?? '').trim()
            if (name) {
                for (const item of mockItems) {
                    item.tags = item.tags.filter((t) => t.toLowerCase() !== name.toLowerCase())
                }
            }
            return { appState: buildMockAppState() }
        }
        case 'bin:delete': {
            const ids = new Set((params?.ids as string[]) ?? [])
            const prune = (nodes: BinNode[]): BinNode[] =>
                nodes
                    .filter((n) => !ids.has(n.id))
                    .map((n) => ({ ...n, children: prune(n.children) }))
            const next = prune(mockBins)
            mockBins.splice(0, mockBins.length, ...next)
            return { appState: buildMockAppState() }
        }
        case 'bin:updateLink': {
            const target = findBin(mockBins, String(params?.id ?? ''))
            if (target) {
                if (params?.name) target.name = String(params.name)
                if (params?.linkedPath !== undefined)
                    target.linkedPath = params.linkedPath ? String(params.linkedPath) : null
                target.autoSync = Boolean(params?.autoSync)
            }
            return { appState: buildMockAppState() }
        }
        case 'bin:unlink': {
            const target = findBin(mockBins, String(params?.id ?? ''))
            if (target) {
                target.linkedPath = null
                target.autoSync = false
            }
            return { appState: buildMockAppState() }
        }
        case 'bin:pickFolderDialog':
            return { cancelled: false, path: 'H:\\Media\\New_Linked_Folder' }
        case 'bin:addFiles': {
            const folderId = String(params?.folderId ?? '')
            const fps = (params?.filePaths as string[]) ?? []
            return { appState: buildMockAppState(), addedCount: folderId ? fps.length : 0 }
        }
        case 'bin:removeFiles': {
            const fps = (params?.filePaths as string[]) ?? []
            return { appState: buildMockAppState(), removedCount: fps.length }
        }
        case 'cache:stats':
            return {
                activeCacheDirectory: 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station',
                isCustomDirectory: false,
                waveformFileCount: 142,
                waveformBytes: 9_856_000,
                waveformSizeText: '9.40 MB',
                videoFileCount: 86,
                videoBytes: 12_478_000,
                videoSizeText: '11.90 MB',
                indexEntryCount: mockItems.length,
                indexBytes: 1_468_000,
                indexSizeText: '1.40 MB',
                totalBytes: 23_802_000,
                totalSizeText: '22.70 MB',
            }
        case 'cache:clear':
            return {
                appState: buildMockAppState(),
                stats: {
                    activeCacheDirectory: 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station',
                    isCustomDirectory: false,
                    waveformFileCount: params?.clearWaveform ? 0 : 142,
                    waveformBytes: params?.clearWaveform ? 0 : 9_856_000,
                    waveformSizeText: params?.clearWaveform ? '0 KB' : '9.40 MB',
                    videoFileCount: params?.clearVideo ? 0 : 86,
                    videoBytes: params?.clearVideo ? 0 : 12_478_000,
                    videoSizeText: params?.clearVideo ? '0 KB' : '11.90 MB',
                    indexEntryCount: params?.clearIndex ? 0 : mockItems.length,
                    indexBytes: params?.clearIndex ? 0 : 1_468_000,
                    indexSizeText: params?.clearIndex ? '0 KB' : '1.40 MB',
                    totalBytes: 0,
                    totalSizeText: '0 KB',
                },
            }
        case 'cache:changeDir':
            return {
                cancelled: false,
                success: true,
                message: 'Đã cập nhật thư mục Cache thành công.',
                appState: buildMockAppState(),
                stats: {
                    activeCacheDirectory: String(
                        params?.newDir || 'C:\\Users\\Studio\\AppData\\Roaming\\Z-station'
                    ),
                    isCustomDirectory: Boolean(params?.newDir),
                    waveformFileCount: 142,
                    waveformBytes: 9_856_000,
                    waveformSizeText: '9.40 MB',
                    videoFileCount: 86,
                    videoBytes: 12_478_000,
                    videoSizeText: '11.90 MB',
                    indexEntryCount: mockItems.length,
                    indexBytes: 1_468_000,
                    indexSizeText: '1.40 MB',
                    totalBytes: 23_802_000,
                    totalSizeText: '22.70 MB',
                },
            }
        case 'update:check':
            return {
                isSuccess: true,
                isUpdateAvailable: false,
                currentVersion: '3.0.0',
                latestVersion: '3.0.0',
                releaseNotes:
                    '• Giao diện hoàn toàn mới theo Design System Rclone-Sync (React + Tailwind v4 + HeroUI).\n• Trình phát Waveform HTML5 60fps, Hover Scrub Video 16-frame, Quick Tag Drawer & quản lý Cache trực quan.',
                sourceDescription: 'GitHub Releases',
            } satisfies UpdateCheckDto
        case 'update:apply':
            return {
                success: false,
                message: 'Chế độ xem trước trình duyệt không hỗ trợ cài đặt OTA.',
            }
        case 'downloader:getState':
            return getMockDownloaderState()
        case 'downloader:saveConfig': {
            const st = getMockDownloaderState()
            if (typeof params?.saveDirectory === 'string') st.saveDirectory = params.saveDirectory
            if (typeof params?.spotdlPath === 'string') st.spotdlPath = params.spotdlPath
            if (typeof params?.ytDlpPath === 'string') st.ytDlpPath = params.ytDlpPath
            if (typeof params?.autoImportToBin === 'boolean')
                st.autoImportToBin = params.autoImportToBin
            if (typeof params?.format === 'string') st.settings.format = params.format
            if (typeof params?.bitrate === 'string') st.settings.bitrate = params.bitrate
            if (typeof params?.overwrite === 'string') st.settings.overwrite = params.overwrite
            if (typeof params?.lyrics === 'boolean') st.settings.lyrics = params.lyrics
            if (typeof params?.artlistFormat === 'string')
                st.settings.artlistFormat = params.artlistFormat
            if (typeof params?.artlistToken === 'string')
                st.settings.artlistToken = params.artlistToken
            if (typeof params?.musicbedToken === 'string')
                st.settings.musicbedToken = params.musicbedToken
            return { ...st, settings: { ...st.settings }, toolStatus: { ...st.toolStatus } }
        }
        case 'downloader:browseSaveDir':
            return { cancelled: true, state: getMockDownloaderState() }
        case 'downloader:browseTool':
            return { cancelled: true, state: getMockDownloaderState() }
        case 'downloader:installTools': {
            const st = getMockDownloaderState()
            emitMockEvent('downloader:toolsProgress', {
                percent: 25,
                message: 'Đang tải yt-dlp.exe...',
            })
            emitMockEvent('downloader:log', {
                message: '[Tools] Đang kiểm tra & tải bộ công cụ vào Tools...',
                level: 'info',
            })
            st.toolStatus.ytDlpOk = true
            st.toolStatus.spotdlOk = true
            st.toolStatus.ffmpegOk = true
            emitMockEvent('downloader:toolsProgress', {
                percent: 100,
                message: 'Đã cài đủ yt-dlp, spotdl & ffmpeg!',
            })
            emitMockEvent('downloader:log', {
                message: '[Tools] Hoàn tất cài đặt yt-dlp.exe, spotdl.exe & ffmpeg.exe.',
                level: 'success',
            })
            return {
                success: true,
                message: 'Đã cài đặt đầy đủ công cụ.',
                state: getMockDownloaderState(),
            }
        }
        case 'downloader:start': {
            const url = String(params?.url ?? '').trim()
            if (!url) return { success: false, message: 'Vui lòng nhập đường dẫn.' }
            const st = getMockDownloaderState()
            st.isDownloading = true
            emitMockEvent('downloader:log', {
                message: `[Downloader] Bắt đầu xử lý: ${url}`,
                level: 'info',
            })
            setTimeout(() => {
                emitMockEvent('downloader:log', {
                    message: '[yt-dlp] Đang trích xuất luồng âm thanh chất lượng cao (320kbps MP3)...',
                    level: 'info',
                })
            }, 250)
            setTimeout(() => {
                st.isDownloading = false
                emitMockEvent('downloader:log', {
                    message: '✓ Tải hoàn tất & đã tự động thêm vào thư viện Z-Station Studio!',
                    level: 'success',
                })
                emitMockEvent('downloader:done', { success: true, importedCount: 1 })
            }, 650)
            return { success: true }
        }
        case 'downloader:cancel': {
            const st = getMockDownloaderState()
            st.isDownloading = false
            emitMockEvent('downloader:log', {
                message: 'Đã dừng tiến trình tải theo yêu cầu.',
                level: 'warn',
            })
            emitMockEvent('downloader:done', { success: false })
            return { ok: true }
        }
        case 'downloader:openSaveDir':
            return { ok: true }
        default:
            return { ok: true }
    }
}

let mockDownloaderStateCache: DownloaderState | null = null
function getMockDownloaderState(): DownloaderState {
    if (!mockDownloaderStateCache) {
        mockDownloaderStateCache = {
            saveDirectory: 'C:\\Users\\Studio\\Music\\Z-Station Downloads',
            spotdlPath: 'C:\\Users\\Studio\\AppData\\Local\\Z-Station_Studio\\Tools\\spotdl.exe',
            ytDlpPath: 'C:\\Users\\Studio\\AppData\\Local\\Z-Station_Studio\\Tools\\yt-dlp.exe',
            apiToken: 'zst_mock_token_a1b2c3d4',
            apiPort: 5500,
            autoImportToBin: true,
            isDownloading: false,
            settings: {
                format: 'mp3',
                bitrate: '320k',
                overwrite: 'skip',
                lyrics: true,
                restrict: false,
                artlistFormat: 'aac',
                artlistToken: '',
                musicbedToken: '',
            },
            toolStatus: {
                ytDlpOk: true,
                ytDlpPath:
                    'C:\\Users\\Studio\\AppData\\Local\\Z-Station_Studio\\Tools\\yt-dlp.exe',
                spotdlOk: false,
                spotdlPath: '',
                ffmpegOk: true,
                ffmpegPath:
                    'C:\\Users\\Studio\\AppData\\Local\\Z-Station_Studio\\Tools\\ffmpeg.exe',
                toolsDir: 'C:\\Users\\Studio\\AppData\\Local\\Z-Station_Studio\\Tools',
            },
        }
    }
    return mockDownloaderStateCache
}

export function invoke<T = unknown>(method: string, params?: unknown): Promise<T> {
    if (!window.chrome?.webview) {
        return handleMockInvoke(method, params as Record<string, unknown> | undefined) as Promise<T>
    }
    ensureListenerAttached()
    const id = `req_${++callCounter}_${Date.now()}`
    return new Promise<T>((resolve, reject) => {
        pending.set(id, {
            resolve: resolve as (value: unknown) => void,
            reject,
        })
        window.chrome!.webview!.postMessage({ id, method, params })
    })
}
