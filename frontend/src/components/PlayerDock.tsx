import { Button, Slider, Tooltip } from '@heroui/react'
import {
    Music as MusicIcon,
    Pause as PauseIcon,
    Play as PlayIcon,
    Repeat as RepeatIcon,
} from '@zappicon/react'
import { Film, Volume2, VolumeX } from 'lucide-react'
import type { PointerEvent } from 'react'
import type { MediaItem, PlayerState } from '../lib/types'
import { toneButton } from './look/buttons'
import { IconTile } from './look/IconTile'
import { Panel } from './look/Panel'
import { TIP } from './look/tip'
import { WaveformCanvas } from './WaveformCanvas'

function formatTime(sec: number): string {
    const s = Math.max(0, Number.isFinite(sec) ? sec : 0)
    const m = Math.floor(s / 60)
    const rem = s % 60
    return `${String(m).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`
}

export function PlayerDock({
    selectedItem,
    playerState,
    volume,
    isMuted,
    isLooping,
    onTogglePlay,
    onToggleLoop,
    onToggleMute,
    onChangeVolume,
    onSeek,
    onSelectionChange,
    onDragOut,
}: {
    selectedItem: MediaItem | null
    playerState: PlayerState
    volume: number
    isMuted: boolean
    isLooping: boolean
    onTogglePlay: () => void
    onToggleLoop: () => void
    onToggleMute: () => void
    onChangeVolume: (vol: number) => void
    onSeek: (sec: number) => void
    onSelectionChange: (inSec: number, outSec: number) => void
    onDragOut: () => void
}) {
    const hasTrim = playerState.outSec > playerState.inSec
    const canPlay = Boolean(selectedItem && (selectedItem.mediaType === 'audio' || selectedItem.mediaType === 'video'))
    const showVisualStrip = Boolean(
        selectedItem &&
            (selectedItem.mediaType === 'audio' ||
                selectedItem.mediaType === 'video' ||
                selectedItem.thumbUrl)
    )

    const handleDragPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0 || !selectedItem) return
        onDragOut()
    }

    return (
        <Panel className="shrink-0 mx-7 mb-4 mt-3 px-4 py-3">
            {/* Row 0: Now Playing Header */}
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                    <IconTile icon={MusicIcon} tone="indigo" size="sm" />
                    <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="text-small font-semibold truncate">
                            {selectedItem ? selectedItem.fileName : 'Chưa chọn Media'}
                        </span>
                        {selectedItem && (
                            <span className="text-xs text-default-500 truncate">
                                {selectedItem.folderName} • {selectedItem.extension} •{' '}
                                {selectedItem.fileSizeText}
                            </span>
                        )}
                    </div>
                </div>

                <span className="text-xs font-mono text-default-500 tabular-nums shrink-0">
                    {formatTime(playerState.currentTime)} / {formatTime(playerState.duration)}
                </span>
            </div>

            {/* Row 1: Mini Preview + Waveform Canvas */}
            {showVisualStrip && selectedItem && (
                <div className="flex items-center gap-3 mt-2.5">
                    {selectedItem.mediaType !== 'audio' && selectedItem.thumbUrl && (
                        <div className="w-[122px] h-[68px] shrink-0 rounded-xl overflow-hidden border border-white/[0.08] bg-[#121212]">
                            <img
                                src={selectedItem.thumbUrl}
                                alt={selectedItem.fileName}
                                className="w-full h-full object-cover"
                            />
                        </div>
                    )}
                    {(selectedItem.mediaType === 'audio' || selectedItem.mediaType === 'video') && (
                        <div className="flex-1 min-w-0">
                            <WaveformCanvas
                                peaks={playerState.peaks}
                                duration={playerState.duration}
                                currentTime={playerState.currentTime}
                                inSec={playerState.inSec}
                                outSec={playerState.outSec}
                                onSeek={onSeek}
                                onSelectionChange={onSelectionChange}
                            />
                        </div>
                    )}
                </div>
            )}

            {/* Row 2: Controls & Native Drag Handle */}
            <div className="flex items-center justify-between gap-4 mt-3">
                <div className="flex items-center gap-2">
                    <Button
                        size="sm"
                        isDisabled={!canPlay}
                        onPress={onTogglePlay}
                        className={canPlay ? toneButton('blue') : undefined}
                        startContent={
                            playerState.isPlaying ? (
                                <PauseIcon className="size-3.5" />
                            ) : (
                                <PlayIcon className="size-3.5" />
                            )
                        }
                    >
                        {playerState.isPlaying ? 'Tạm dừng (Space)' : 'Phát (Space)'}
                    </Button>

                    <Button
                        size="sm"
                        variant="flat"
                        color={isLooping ? 'primary' : 'default'}
                        onPress={onToggleLoop}
                        startContent={<RepeatIcon className="size-3.5" />}
                    >
                        Lặp (L)
                    </Button>

                    {hasTrim && (
                        <span className="text-xs px-2 py-1 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-400/30 tabular-nums">
                            Trim {formatTime(playerState.inSec)} – {formatTime(playerState.outSec)}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                        <Button
                            isIconOnly
                            size="sm"
                            variant="light"
                            onPress={onToggleMute}
                            aria-label="Mute"
                        >
                            {isMuted || volume === 0 ? (
                                <VolumeX className="size-4 text-default-400" />
                            ) : (
                                <Volume2 className="size-4 text-default-500" />
                            )}
                        </Button>
                        <Slider
                            size="sm"
                            minValue={0}
                            maxValue={1}
                            step={0.02}
                            value={isMuted ? 0 : volume}
                            onChange={(v) => onChangeVolume(Array.isArray(v) ? v[0] : v)}
                            className="w-24"
                            aria-label="Âm lượng"
                        />
                    </div>

                    <Tooltip
                        {...TIP}
                        content="BẤM GIỮ CHUỘT và kéo thả thẳng vào DaVinci Resolve, Premiere Pro, CapCut..."
                    >
                        <button
                            type="button"
                            disabled={!selectedItem}
                            onPointerDown={handleDragPointerDown}
                            className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-sky-400/30 text-xs font-semibold text-foreground disabled:opacity-40 transition-colors cursor-grab active:cursor-grabbing"
                        >
                            <Film className="size-3.5 text-sky-400" />
                            <span>Kéo file vào phần mềm</span>
                            <span className="text-default-400 font-normal">
                                {hasTrim ? '(Đoạn chọn)' : '(Toàn bộ)'}
                            </span>
                        </button>
                    </Tooltip>
                </div>
            </div>
        </Panel>
    )
}
