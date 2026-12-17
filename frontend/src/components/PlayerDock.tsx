import { Button, cn, Slider, Tooltip } from '@heroui/react'
import {
    Music as MusicIcon,
    Pause as PauseIcon,
    Play as PlayIcon,
    Repeat as RepeatIcon,
} from '@zappicon/react'
import { Film, Image as ImageIcon, PenTool as PenToolIcon, Volume2, VolumeX } from 'lucide-react'
import type { PointerEvent } from 'react'
import type { MediaItem, PlayerState } from '../lib/types'
import { IconTile } from './look/IconTile'
import { AssetTile } from './look/AssetTile'
import { ASSET_INK, assetToneOfMedia } from './look/assetTone'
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
        <Panel className="shrink-0 mx-6 mb-4 mt-3 px-4 py-3">
            {/* Row 0: Now Playing Header */}
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                    {selectedItem ? (
                        <AssetTile
                            icon={
                                selectedItem.mediaType === 'video'
                                    ? Film
                                    : selectedItem.mediaType === 'image'
                                      ? ImageIcon
                                      : selectedItem.mediaType === 'design'
                                        ? PenToolIcon
                                        : MusicIcon
                            }
                            tone={assetToneOfMedia(selectedItem.mediaType)}
                            size="lg"
                        />
                    ) : (
                        <IconTile icon={MusicIcon} size="sm" />
                    )}
                    <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="text-sm font-medium truncate text-ink">
                            {selectedItem ? selectedItem.fileName : 'Chưa chọn media'}
                        </span>
                        {selectedItem && (
                            <span className="text-xs text-ink-3 truncate">
                                {selectedItem.folderName} · {selectedItem.extension} ·{' '}
                                {selectedItem.fileSizeText}
                            </span>
                        )}
                    </div>
                </div>

                <span className="text-xs font-mono text-ink-3 tabular-nums shrink-0">
                    {formatTime(playerState.currentTime)} / {formatTime(playerState.duration)}
                </span>
            </div>

            {/* Row 1: Mini Preview + Waveform Canvas */}
            {showVisualStrip && selectedItem && (
                <div className="flex items-center gap-3 mt-2.5">
                    {selectedItem.mediaType !== 'audio' && selectedItem.thumbUrl && (
                        <div className="w-[122px] h-[68px] shrink-0 rounded-lg overflow-hidden border border-white/[0.08] bg-canvas">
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
                                accentColor={ASSET_INK[assetToneOfMedia(selectedItem.mediaType)]}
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
                        radius="md"
                        isDisabled={!canPlay}
                        onPress={onTogglePlay}
                        className={
                            canPlay
                                ? 'h-9 bg-signal text-[#04140a] text-[13px] font-semibold hover:bg-[#3ae278] transition-colors px-4'
                                : 'h-9 bg-white/[0.04] text-ink-3 text-[13px] ring-1 ring-inset ring-white/[0.06] px-4'
                        }
                        startContent={
                            playerState.isPlaying ? (
                                <PauseIcon className="size-4" />
                            ) : (
                                <PlayIcon className="size-4" />
                            )
                        }
                    >
                        {playerState.isPlaying ? 'Tạm dừng (Space)' : 'Phát (Space)'}
                    </Button>

                    <Button
                        size="sm"
                        radius="md"
                        variant="light"
                        onPress={onToggleLoop}
                        className={cn(
                            'h-9 px-3 text-[13px] font-medium rounded-md transition-colors',
                            isLooping
                                ? 'bg-white/[0.09] text-ink ring-1 ring-inset ring-white/[0.12]'
                                : 'text-ink-2 hover:text-ink hover:bg-white/[0.04]'
                        )}
                        startContent={
                            <RepeatIcon className={cn('size-4', isLooping ? 'text-signal' : 'text-ink-3')} />
                        }
                    >
                        Lặp (L)
                    </Button>

                    {hasTrim && (
                        <span className="inline-flex items-center h-7 px-2 rounded-md bg-white/[0.05] text-xs font-mono text-ink-2 tabular-nums">
                            Trim {formatTime(playerState.inSec)} – {formatTime(playerState.outSec)}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                        <Button
                            isIconOnly
                            size="sm"
                            radius="md"
                            variant="light"
                            onPress={onToggleMute}
                            aria-label="Mute"
                            className="size-9 min-w-9 rounded-md text-ink-2 hover:text-ink hover:bg-white/[0.05]"
                        >
                            {isMuted || volume === 0 ? (
                                <VolumeX className="size-4" />
                            ) : (
                                <Volume2 className="size-4" />
                            )}
                        </Button>
                        <Slider
                            size="sm"
                            color="foreground"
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
                            className="flex items-center gap-2 h-9 px-3 rounded-md bg-white/[0.05] hover:bg-white/[0.08] ring-1 ring-inset ring-white/[0.07] text-[13px] font-medium text-ink disabled:opacity-40 transition-colors cursor-grab active:cursor-grabbing"
                        >
                            <Film className="size-4 text-ink-3" />
                            <span>Kéo file vào phần mềm</span>
                            <span className="text-ink-3 font-normal">
                                {hasTrim ? '(Đoạn chọn)' : '(Toàn bộ)'}
                            </span>
                        </button>
                    </Tooltip>
                </div>
            </div>
        </Panel>
    )
}
