import { Button, cn, Tooltip } from '@heroui/react'
import { Music, Sparkles, X } from 'lucide-react'
import type { KeyMode } from '../lib/types'
import { TIP } from './look/tip'

export const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

const WHITE_NOTES = [0, 2, 4, 5, 7, 9, 11] as const
const BLACK_NOTES: Array<{ pc: number; leftPct: number }> = [
    { pc: 1, leftPct: 9.2 },
    { pc: 3, leftPct: 23.6 },
    { pc: 6, leftPct: 52.2 },
    { pc: 8, leftPct: 66.5 },
    { pc: 10, leftPct: 80.8 },
]

// Camelot Wheel codes (Major = B, Minor = A)
const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B']
const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A']

export function formatSelectedKeyPill(keyRoot: number | null, keyMode: KeyMode): string | null {
    if (keyRoot !== null && keyRoot >= 0 && keyRoot < 12) {
        const note = PITCH_NAMES[keyRoot]
        if (keyMode === 'minor') return `${note}m`
        if (keyMode === 'major') return `${note} Maj`
        return note
    }
    if (keyMode === 'major') return 'Major'
    if (keyMode === 'minor') return 'Minor'
    return null
}

export interface KeyScanProgress {
    isRunning: boolean
    processed: number
    total: number
    detected: number
}

export function PianoKeyFilter({
    keyRoot,
    keyMode,
    includeRelativeKey,
    keyCounts,
    detectedKeyCount,
    unanalyzedLocalAudioCount,
    scanProgress,
    onChangeKeyRoot,
    onChangeKeyMode,
    onToggleRelativeKey,
    onReset,
    onStartAnalyze,
    onCancelAnalyze,
    onClose,
}: {
    keyRoot: number | null
    keyMode: KeyMode
    includeRelativeKey: boolean
    keyCounts: number[]
    detectedKeyCount: number
    unanalyzedLocalAudioCount: number
    scanProgress: KeyScanProgress | null
    onChangeKeyRoot: (root: number | null) => void
    onChangeKeyMode: (mode: KeyMode) => void
    onToggleRelativeKey: () => void
    onReset: () => void
    onStartAnalyze: () => void
    onCancelAnalyze: () => void
    onClose: () => void
}) {
    const counts = keyCounts.length === 12 ? keyCounts : new Array<number>(12).fill(0)
    const hasFilter = keyRoot !== null || keyMode !== 'all'

    // Highlight relative key visually when "Gam song song" is enabled
    const relativePc =
        includeRelativeKey && keyRoot !== null
            ? keyMode === 'major'
                ? (keyRoot + 9) % 12
                : keyMode === 'minor'
                  ? (keyRoot + 3) % 12
                  : null
            : null

    const activeCamelot =
        keyRoot !== null
            ? keyMode === 'minor'
                ? CAMELOT_MINOR[keyRoot]
                : keyMode === 'major'
                  ? CAMELOT_MAJOR[keyRoot]
                  : `${CAMELOT_MAJOR[keyRoot]}/${CAMELOT_MINOR[keyRoot]}`
            : null

    const relativeLabel =
        relativePc !== null
            ? keyMode === 'major'
                ? `${PITCH_NAMES[relativePc]}m (${CAMELOT_MINOR[relativePc]})`
                : `${PITCH_NAMES[relativePc]} Maj (${CAMELOT_MAJOR[relativePc]})`
            : null

    const isScanning = Boolean(scanProgress?.isRunning)
    const scanPct =
        scanProgress && scanProgress.total > 0
            ? Math.min(100, Math.round((scanProgress.processed / scanProgress.total) * 100))
            : 0

    return (
        <div className="px-4 py-2.5 border-b border-white/[0.07] bg-[#141417]/95 shrink-0">
            <div className="flex flex-wrap items-center gap-4">
                {/* 12-Note Interactive Piano Keyboard */}
                <div className="w-[330px] sm:w-[368px] shrink-0">
                    <div className="relative grid grid-cols-7 gap-[3px] h-[68px] select-none">
                        {WHITE_NOTES.map((pc) => {
                            const count = counts[pc] ?? 0
                            const avail = count > 0
                            const active = keyRoot === pc
                            const isRel = relativePc === pc
                            return (
                                <button
                                    key={pc}
                                    type="button"
                                    onClick={() => onChangeKeyRoot(active ? null : pc)}
                                    title={`${PITCH_NAMES[pc]} (${count} file)`}
                                    className={cn(
                                        'relative flex flex-col items-center justify-end pb-1.5 rounded-b-md border text-[11px] font-bold transition-all cursor-pointer',
                                        active
                                            ? 'bg-[#1ed760] text-black border-white shadow-[0_0_12px_rgba(30,215,96,0.45)]'
                                            : isRel
                                              ? 'bg-[#e6e6ee] text-[#141418] border-amber-400 ring-1 ring-amber-400/70'
                                              : avail
                                                ? 'bg-[#dedee6] hover:bg-white text-[#18181c] border-white/20'
                                                : 'bg-[#26262d] hover:bg-[#31313a] text-[#7a7a88] border-white/[0.08]'
                                    )}
                                >
                                    {count > 0 && (
                                        <span
                                            className={cn(
                                                'text-[9px] font-semibold leading-none mb-0.5 tabular-nums',
                                                active ? 'text-black/75' : 'text-[#525260]'
                                            )}
                                        >
                                            {count}
                                        </span>
                                    )}
                                    <span className="leading-none">{PITCH_NAMES[pc]}</span>
                                </button>
                            )
                        })}

                        {BLACK_NOTES.map(({ pc, leftPct }) => {
                            const count = counts[pc] ?? 0
                            const avail = count > 0
                            const active = keyRoot === pc
                            const isRel = relativePc === pc
                            return (
                                <button
                                    key={pc}
                                    type="button"
                                    onClick={() => onChangeKeyRoot(active ? null : pc)}
                                    title={`${PITCH_NAMES[pc]} (${count} file)`}
                                    style={{ left: `${leftPct}%` }}
                                    className={cn(
                                        'absolute top-0 z-10 w-[10.8%] h-[41px] flex flex-col items-center justify-end pb-1 rounded-b-[5px] border text-[9.5px] font-bold transition-all cursor-pointer',
                                        active
                                            ? 'bg-[#1ed760] text-black border-white shadow-[0_0_12px_rgba(30,215,96,0.55)]'
                                            : isRel
                                              ? 'bg-[#353542] text-amber-300 border-amber-400 ring-1 ring-amber-400/70'
                                              : avail
                                                ? 'bg-[#2f2f3b] hover:bg-[#3f3f4e] text-white border-white/25'
                                                : 'bg-[#121216] hover:bg-[#1e1e26] text-[#666674] border-white/12'
                                    )}
                                >
                                    {count > 0 && (
                                        <span
                                            className={cn(
                                                'text-[8px] font-semibold leading-none mb-0.5 tabular-nums',
                                                active ? 'text-black/75' : 'text-[#1ed760]'
                                            )}
                                        >
                                            {count}
                                        </span>
                                    )}
                                    <span className="leading-none">{PITCH_NAMES[pc]}</span>
                                </button>
                            )
                        })}
                    </div>
                </div>

                {/* Controls: Major/Minor + Relative Key + FFT Scan + Reset */}
                <div className="flex flex-col gap-2 flex-1 min-w-[260px]">
                    <div className="flex flex-wrap items-center gap-2">
                        {/* Major / Minor Segmented */}
                        <div className="flex items-center p-0.5 rounded-full bg-[#0e0e11] border border-white/[0.08]">
                            {(
                                [
                                    { id: 'all', label: 'Tất cả' },
                                    { id: 'major', label: 'Major (Trưởng)' },
                                    { id: 'minor', label: 'Minor (Thứ)' },
                                ] as const
                            ).map((m) => (
                                <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => onChangeKeyMode(m.id)}
                                    className={cn(
                                        'h-6 px-2.5 rounded-full text-[11.5px] transition-colors cursor-pointer',
                                        keyMode === m.id
                                            ? 'bg-[#1ed760] text-black font-bold'
                                            : 'text-[#b3b3b3] hover:text-white font-medium'
                                    )}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>

                        {/* Relative Key Toggle */}
                        <Tooltip
                            {...TIP}
                            content="Tự động ghép thêm gam song song hài hoà (VD: Am ↔ C Major)"
                        >
                            <button
                                type="button"
                                onClick={onToggleRelativeKey}
                                className={cn(
                                    'h-7 px-2.5 rounded-full text-[11.5px] font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5',
                                    includeRelativeKey
                                        ? 'bg-amber-400/15 text-amber-300 border-amber-400/40'
                                        : 'bg-[#1f1f1f] text-[#b3b3b3] border-white/[0.06] hover:text-white'
                                )}
                            >
                                <Music className="size-3" />
                                <span>Gam song song</span>
                            </button>
                        </Tooltip>

                        {hasFilter && (
                            <Button
                                size="sm"
                                variant="flat"
                                onPress={onReset}
                                startContent={<X className="size-3" />}
                                className="h-7 min-w-0 px-2.5 rounded-full text-[11.5px] bg-white/[0.08] text-white hover:bg-white/[0.14]"
                            >
                                Xóa lọc gam
                            </Button>
                        )}

                        <button
                            type="button"
                            onClick={onClose}
                            title="Ẩn bàn phím Piano"
                            className="ml-auto p-1 rounded-lg text-[#8c8c98] hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                        >
                            <X className="size-4" />
                        </button>
                    </div>

                    {/* Status + FFT Auto-Detect Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#a6a6b2]">
                        <div className="flex flex-wrap items-center gap-2">
                            {keyRoot !== null ? (
                                <span className="inline-flex items-center gap-1.5 text-white font-medium">
                                    <span className="px-2 py-0.5 rounded-md bg-[#1ed760]/20 text-[#1ed760] border border-[#1ed760]/40 font-bold">
                                        {formatSelectedKeyPill(keyRoot, keyMode)}
                                        {activeCamelot ? ` · ${activeCamelot}` : ''}
                                    </span>
                                    {relativeLabel && (
                                        <span className="text-amber-300/90 text-[11px]">
                                            + song song {relativeLabel}
                                        </span>
                                    )}
                                </span>
                            ) : (
                                <span>
                                    Bấm phím đàn để lọc theo gam • Đã nhận diện{' '}
                                    <strong className="text-white tabular-nums">{detectedKeyCount}</strong> file
                                </span>
                            )}
                        </div>

                        {/* FFT Key Scanner */}
                        <div className="flex items-center gap-2">
                            {isScanning && scanProgress ? (
                                <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#1ed760]/10 border border-[#1ed760]/30">
                                    <div className="w-20 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                        <div
                                            className="h-full bg-[#1ed760] transition-all duration-150"
                                            style={{ width: `${scanPct}%` }}
                                        />
                                    </div>
                                    <span className="text-[11px] text-[#1ed760] font-semibold tabular-nums">
                                        {scanProgress.processed}/{scanProgress.total} (+{scanProgress.detected})
                                    </span>
                                    <button
                                        type="button"
                                        onClick={onCancelAnalyze}
                                        className="text-[11px] text-white/75 hover:text-white underline cursor-pointer"
                                    >
                                        Dừng
                                    </button>
                                </div>
                            ) : unanalyzedLocalAudioCount > 0 ? (
                                <Tooltip
                                    {...TIP}
                                    content="Phân tích âm thanh bằng FFT cho các file đã có trên máy chưa ghi gam trong tên (tuyệt đối bỏ qua file Cloud)"
                                >
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        onPress={onStartAnalyze}
                                        startContent={<Sparkles className="size-3 text-[#1ed760]" />}
                                        className="h-6 min-w-0 px-2.5 rounded-full text-[11px] font-semibold bg-[#1ed760]/15 text-[#1ed760] border border-[#1ed760]/30 hover:bg-[#1ed760]/25"
                                    >
                                        Dò gam FFT ({unanalyzedLocalAudioCount} file trên máy)
                                    </Button>
                                </Tooltip>
                            ) : null}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
