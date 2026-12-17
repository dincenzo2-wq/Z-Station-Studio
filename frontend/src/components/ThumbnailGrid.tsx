import { cn } from '@heroui/react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
    Film as FilmIcon,
    Folder as FolderIcon,
    Image as ImageIcon,
    Music as MusicIcon,
    PenNib as PenNibIcon,
} from '@zappicon/react'
import { Cloud } from 'lucide-react'
import { type MouseEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { BinNode, MediaItem } from '../lib/types'
import { AssetTile } from './look/AssetTile'
import { assetToneOfBin, assetToneOfMedia } from './look/assetTone'
import { SURFACE, SURFACE_HOVER } from './look/Panel'

const fmt = (n: number) => n.toLocaleString('vi-VN')

function formatScrubTime(sec: number): string {
    const s = Math.max(0, sec)
    const m = Math.floor(s / 60)
    const r = Math.floor(s % 60)
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function ThumbnailCard({
    item,
    index,
    cardWidth,
    selected,
    isActive,
    onClick,
    onDoubleClick,
    onRequestThumb,
    onRequestStrip,
    onStartDrag,
    onContextMenu,
}: {
    item: MediaItem
    index: number
    cardWidth: number
    selected: boolean
    isActive: boolean
    onClick: (item: MediaItem, index: number, ev: MouseEvent) => void
    onDoubleClick: (item: MediaItem) => void
    onRequestThumb: (filePath: string) => void
    onRequestStrip: (filePath: string) => void
    onStartDrag: (item: MediaItem) => void
    onContextMenu: (item: MediaItem, x: number, y: number) => void
}) {
    const [hoverRatio, setHoverRatio] = useState<number | null>(null)
    const dragStartRef = useRef<{ x: number; y: number; fired: boolean } | null>(null)
    const hoverVideoRef = useRef<HTMLVideoElement | null>(null)
    const thumbHeight = Math.round((cardWidth * 9) / 16)

    useEffect(() => {
        if (item.mediaType !== 'audio' && !item.hasThumb && !item.isCloudOnly) {
            onRequestThumb(item.filePath)
        }
    }, [item.filePath, item.mediaType, item.hasThumb, item.isCloudOnly, onRequestThumb])

    useEffect(() => {
        const v = hoverVideoRef.current
        if (!v || hoverRatio === null) return
        if (Number.isFinite(v.duration) && v.duration > 0) {
            const target = hoverRatio * v.duration
            if (Math.abs(v.currentTime - target) > 0.12) {
                try {
                    v.currentTime = target
                } catch {
                    // ignore seek errors before metadata is ready
                }
            }
        }
    }, [hoverRatio])

    const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return
        dragStartRef.current = { x: e.clientX, y: e.clientY, fired: false }
    }

    const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
        const d = dragStartRef.current
        if (!d || d.fired) return
        const dx = e.clientX - d.x
        const dy = e.clientY - d.y
        if (dx * dx + dy * dy >= 49) {
            d.fired = true
            dragStartRef.current = null
            onStartDrag(item)
        }
    }

    const frameIdx =
        hoverRatio !== null ? Math.min(15, Math.max(0, Math.floor(hoverRatio * 16))) : 0

    return (
        <div
            style={{ width: `${cardWidth}px` }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={() => {
                dragStartRef.current = null
            }}
            onPointerCancel={() => {
                dragStartRef.current = null
            }}
            onClick={(e) => onClick(item, index, e)}
            onContextMenu={(e) => {
                e.preventDefault()
                onContextMenu(item, e.clientX, e.clientY)
            }}
            onDoubleClick={() => onDoubleClick(item)}
            className={cn(
                'flex flex-col overflow-hidden transition-colors cursor-pointer select-none',
                SURFACE,
                SURFACE_HOVER,
                selected && 'bg-signal/[0.05] shadow-[0_0_0_1px_rgb(30_215_96/0.6)]',
                !selected && isActive && 'shadow-[0_0_0_1px_rgb(30_215_96/0.35)]'
            )}
        >
            {/* 16:9 Media Preview Box with Hover Scrubbing */}
            <div
                style={{ height: `${thumbHeight}px` }}
                onMouseEnter={() => {
                    if (item.mediaType === 'video' && !item.hasStrip && !item.isCloudOnly) {
                        onRequestStrip(item.filePath)
                    }
                }}
                onMouseMove={(e) => {
                    if (item.mediaType !== 'video' || item.isCloudOnly) return
                    const rect = e.currentTarget.getBoundingClientRect()
                    if (rect.width <= 0) return
                    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
                    setHoverRatio(ratio)
                }}
                onMouseLeave={() => setHoverRatio(null)}
                className="relative w-full bg-[#0e0f11] overflow-hidden"
            >
                {item.mediaType === 'video' &&
                !item.isCloudOnly &&
                item.hasStrip &&
                item.stripUrl &&
                hoverRatio !== null ? (
                    <div
                        className="w-full h-full bg-no-repeat"
                        style={{
                            backgroundImage: `url("${item.stripUrl}")`,
                            backgroundSize: '1600% 100%',
                            backgroundPosition: `${(frameIdx / 15) * 100}% 0%`,
                        }}
                    />
                ) : item.mediaType === 'video' &&
                  !item.isCloudOnly &&
                  item.previewUrl &&
                  hoverRatio !== null ? (
                    <video
                        ref={hoverVideoRef}
                        src={item.previewUrl}
                        muted
                        autoPlay
                        loop
                        playsInline
                        preload="auto"
                        className="w-full h-full object-cover pointer-events-none"
                    />
                ) : item.thumbUrl ? (
                    <img
                        src={item.thumbUrl}
                        alt={item.fileName}
                        draggable={false}
                        className="w-full h-full object-cover"
                    />
                ) : (
                    <div className="flex items-center justify-center w-full h-full bg-white/[0.02]">
                        <AssetTile
                            icon={
                                item.mediaType === 'video'
                                    ? FilmIcon
                                    : item.mediaType === 'image'
                                      ? ImageIcon
                                      : item.mediaType === 'design'
                                        ? PenNibIcon
                                        : MusicIcon
                            }
                            tone={assetToneOfMedia(item.mediaType)}
                            size="xl"
                        />
                    </div>
                )}

                {/* Top-Left Format / Resolution Badge */}
                <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/65 text-[11px] font-mono font-medium text-ink/90 backdrop-blur-xs">
                    {item.resolutionBadge || item.extension}
                </span>

                {/* Top-Right Cloud-Only Indicator */}
                {item.isCloudOnly && (
                    <span
                        title="File đang trên Cloud — bấm để tự động tải về và phát"
                        className="absolute top-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/65 text-[11px] font-mono font-medium text-ink/90 backdrop-blur-xs"
                    >
                        <Cloud className="size-3 text-ink-2" />
                        <span>Cloud</span>
                    </span>
                )}

                {/* Bottom-Right Duration / Size Badge */}
                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/65 text-[11px] font-mono font-medium text-ink/90 tabular-nums">
                    {item.duration > 0 ? item.durationText : item.fileSizeText}
                </span>

                {/* Video Hover Scrub Playhead + Progress (local files only) */}
                {item.mediaType === 'video' && !item.isCloudOnly && hoverRatio !== null && (
                    <>
                        {item.duration > 0 && (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-ink text-[11px] font-mono font-semibold text-[#0e0f11] tabular-nums">
                                {formatScrubTime(hoverRatio * item.duration)}
                            </span>
                        )}
                        <span
                            className="pointer-events-none absolute inset-y-0 w-px bg-ink"
                            style={{ left: `${hoverRatio * 100}%` }}
                        />
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/50">
                            <div
                                className="h-full bg-signal"
                                style={{ width: `${hoverRatio * 100}%` }}
                            />
                        </div>
                    </>
                )}
            </div>

            {/* Footer */}
            <div className="px-3 py-2 flex flex-col gap-1">
                <div className="text-sm font-medium truncate text-ink">
                    {item.fileName}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs font-mono text-ink-3">
                    <span className="truncate">{item.folderName}</span>
                    <span className="tabular-nums shrink-0">{item.fileSizeText}</span>
                </div>
            </div>
        </div>
    )
}

function FolderCard({
    folder,
    cardWidth,
    onClick,
}: {
    folder: BinNode
    cardWidth: number
    onClick: (id: string) => void
}) {
    const thumbHeight = Math.round((cardWidth * 9) / 16)

    return (
        <button
            type="button"
            style={{ width: `${cardWidth}px` }}
            onClick={() => onClick(folder.id)}
            className={cn(
                'flex flex-col overflow-hidden text-left transition-colors cursor-pointer select-none',
                SURFACE,
                SURFACE_HOVER
            )}
        >
            {/* 16:9 Folder Preview Box */}
            <div
                style={{ height: `${thumbHeight}px` }}
                className="relative w-full flex items-center justify-center bg-[#0e0f11] overflow-hidden"
            >
                <AssetTile icon={FolderIcon} tone={assetToneOfBin(folder)} size="xl" />
            </div>

            {/* Footer */}
            <div className="px-3 py-2 flex flex-col gap-1">
                <div className="text-sm font-medium truncate text-ink">{folder.name}</div>
                <div className="flex items-center justify-between gap-2 text-xs font-mono text-ink-3">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span className="truncate">{fmt(folder.children.length)} thư mục con</span>
                        {folder.linkedPath ? (
                            folder.isLinkValid === false ? (
                                <span
                                    title={`Không tìm thấy: ${folder.linkedPath}`}
                                    className="inline-flex items-center gap-1 text-[#d6a24a] shrink-0"
                                >
                                    <span className="size-1.5 rounded-full bg-[#d6a24a]" aria-hidden="true" />
                                    Mất link
                                </span>
                            ) : (
                                <span title="Đã liên kết" className="inline-flex items-center shrink-0">
                                    <span className="size-1.5 rounded-full bg-signal" aria-hidden="true" />
                                    <span className="sr-only">Đã liên kết</span>
                                </span>
                            )
                        ) : (
                            <span className="shrink-0">Chưa link</span>
                        )}
                    </span>
                    <span className="tabular-nums shrink-0">{fmt(folder.totalCount)} media</span>
                </div>
            </div>
        </button>
    )
}

export function ThumbnailGrid({
    items,
    subfolders,
    thumbSize,
    selectedPaths,
    activeFilePath,
    onSelectSubfolder,
    onItemClick,
    onItemDoubleClick,
    onRequestThumb,
    onRequestStrip,
    onStartDrag,
    onItemContextMenu,
}: {
    items: MediaItem[]
    subfolders: BinNode[]
    thumbSize: number
    selectedPaths: Set<string>
    activeFilePath: string | null
    onSelectSubfolder: (id: string) => void
    onItemClick: (item: MediaItem, index: number, ev: MouseEvent) => void
    onItemDoubleClick: (item: MediaItem) => void
    onRequestThumb: (filePath: string) => void
    onRequestStrip: (filePath: string) => void
    onStartDrag: (item: MediaItem) => void
    onItemContextMenu: (item: MediaItem, x: number, y: number) => void
}) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const [containerWidth, setContainerWidth] = useState(900)

    useEffect(() => {
        const el = scrollRef.current
        if (!el) return
        const ro = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width ?? 900
            setContainerWidth(Math.max(260, w))
        })
        ro.observe(el)
        return () => ro.disconnect()
    }, [])

    const gap = 12
    const paddingX = 32
    const usableW = Math.max(thumbSize, containerWidth - paddingX)
    const cols = Math.max(1, Math.floor((usableW + gap) / (thumbSize + gap)))
    const totalCells = subfolders.length + items.length
    const rowCount = Math.ceil(totalCells / cols)
    const cardHeight = Math.round((thumbSize * 9) / 16) + 56 + gap

    const rows = useMemo(() => {
        const out: { startIdx: number; folders: BinNode[]; media: { item: MediaItem; index: number }[] }[] = []
        for (let r = 0; r < rowCount; r++) {
            const startIdx = r * cols
            const folders: BinNode[] = []
            const media: { item: MediaItem; index: number }[] = []
            for (let c = 0; c < cols; c++) {
                const cell = startIdx + c
                if (cell < subfolders.length) {
                    folders.push(subfolders[cell])
                } else if (cell < totalCells) {
                    const index = cell - subfolders.length
                    media.push({ item: items[index], index })
                }
            }
            out.push({ startIdx, folders, media })
        }
        return out
    }, [items, subfolders, cols, rowCount, totalCells])

    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => cardHeight,
        overscan: 4,
    })

    return (
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto show-scrollbar px-4 py-3">
            <div
                style={{
                    height: `${virtualizer.getTotalSize()}px`,
                    width: '100%',
                    position: 'relative',
                }}
            >
                {virtualizer.getVirtualItems().map((vRow) => {
                    const row = rows[vRow.index]
                    if (!row) return null
                    return (
                        <div
                            key={vRow.index}
                            style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                width: '100%',
                                transform: `translateY(${vRow.start}px)`,
                            }}
                            className="flex items-start gap-3"
                        >
                            {row.folders.map((sf) => (
                                <FolderCard
                                    key={sf.id}
                                    folder={sf}
                                    cardWidth={thumbSize}
                                    onClick={onSelectSubfolder}
                                />
                            ))}
                            {row.media.map(({ item, index }) => (
                                <ThumbnailCard
                                    key={item.filePath}
                                    item={item}
                                    index={index}
                                    cardWidth={thumbSize}
                                    selected={selectedPaths.has(item.filePath)}
                                    isActive={activeFilePath === item.filePath}
                                    onClick={onItemClick}
                                    onDoubleClick={onItemDoubleClick}
                                    onRequestThumb={onRequestThumb}
                                    onRequestStrip={onRequestStrip}
                                    onStartDrag={onStartDrag}
                                    onContextMenu={onItemContextMenu}
                                />
                            ))}
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
