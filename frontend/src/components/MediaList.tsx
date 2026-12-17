import { Button, cn } from '@heroui/react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
    AngleDownSmall as AngleDownSmallIcon,
    AngleRightSmall as AngleRightSmallIcon,
    AngleUpSmall as AngleUpSmallIcon,
    Folder as FolderIcon,
    Image as ImageIcon,
    Music as MusicIcon,
    Pause as PauseIcon,
    PenNib as PenNibIcon,
    Play as PlayIcon,
    Film as FilmIcon,
} from '@zappicon/react'
import { Cloud } from 'lucide-react'
import { type MouseEvent, type PointerEvent, useRef } from 'react'
import type { BinNode, MediaItem, SortField } from '../lib/types'
import { IconTile } from './look/IconTile'
import { AssetTile } from './look/AssetTile'
import { ASSET_TINT, assetToneOfBin, assetToneOfMedia } from './look/assetTone'

const ROW_HEIGHT = 48
const FOLDER_COLS = 'grid-cols-[minmax(0,1fr)_132px_112px_40px]'
const FILE_COLS =
    'grid-cols-[32px_minmax(180px,1.7fr)_112px_minmax(120px,1fr)_120px_68px_68px_84px] max-[1119px]:grid-cols-[32px_minmax(150px,1fr)_104px_112px_64px_64px_80px]'

const fmt = (n: number) => n.toLocaleString('vi-VN')

export function MediaList({
    items,
    subfolders,
    selectedPaths,
    activeFilePath,
    isPlaying,
    sortBy,
    sortDesc,
    onSort,
    onSelectSubfolder,
    onItemClick,
    onItemDoubleClick,
    onTogglePlayItem,
    onStartDrag,
    onItemContextMenu,
}: {
    items: MediaItem[]
    subfolders: BinNode[]
    selectedPaths: Set<string>
    activeFilePath: string | null
    isPlaying: boolean
    sortBy: SortField
    sortDesc: boolean
    onSort: (field: SortField) => void
    onSelectSubfolder: (id: string) => void
    onItemClick: (item: MediaItem, index: number, ev: MouseEvent) => void
    onItemDoubleClick: (item: MediaItem) => void
    onTogglePlayItem: (item: MediaItem) => void
    onStartDrag: (item: MediaItem) => void
    onItemContextMenu: (item: MediaItem, x: number, y: number) => void
}) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const dragStartRef = useRef<{ x: number; y: number; item: MediaItem; fired: boolean } | null>(null)

    const virtualizer = useVirtualizer({
        count: items.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => ROW_HEIGHT,
        overscan: 12,
    })

    const SortIndicator = ({ field }: { field: SortField }) => {
        if (sortBy !== field) return null
        return sortDesc ? (
            <AngleDownSmallIcon className="size-3.5 text-ink-2" />
        ) : (
            <AngleUpSmallIcon className="size-3.5 text-ink-2" />
        )
    }

    const handleRowPointerDown = (item: MediaItem, e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return
        if ((e.target as HTMLElement).closest('button')) return
        dragStartRef.current = { x: e.clientX, y: e.clientY, item, fired: false }
    }

    const handleRowPointerMove = (e: PointerEvent<HTMLDivElement>) => {
        const drag = dragStartRef.current
        if (!drag || drag.fired) return
        const dx = e.clientX - drag.x
        const dy = e.clientY - drag.y
        if (dx * dx + dy * dy >= 49) {
            drag.fired = true
            dragStartRef.current = null
            onStartDrag(drag.item)
        }
    }

    const clearDrag = () => {
        dragStartRef.current = null
    }

    const renderTypeIcon = (item: MediaItem, activeRow: boolean) => {
        if (activeRow && isPlaying && (item.mediaType === 'audio' || item.mediaType === 'video')) {
            return <PauseIcon className="size-4 text-signal" />
        }
        switch (item.mediaType) {
            case 'video':
                return <FilmIcon className="size-4" />
            case 'image':
                return <ImageIcon className="size-4" />
            case 'design':
                return <PenNibIcon className="size-4" />
            default:
                return <PlayIcon className="size-4" />
        }
    }

    if (items.length === 0 && subfolders.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center flex-1 py-16 px-6 text-center">
                <IconTile icon={MusicIcon} size="xl" className="mb-4" />
                <h2 className="text-base font-medium text-ink">Không tìm thấy media phù hợp</h2>
                <p className="text-sm leading-6 text-ink-2 max-w-md mt-2">
                    Thử đổi từ khóa tìm kiếm, chọn thư mục Bin khác hoặc kéo thả file trực tiếp từ Windows Explorer vào đây.
                </p>
            </div>
        )
    }

    return (
        <div className="flex flex-col flex-1 min-h-0">
            {/* Subfolders List Section (always shown when parent folder has child bins) */}
            {subfolders.length > 0 && (
                <div
                    className={cn(
                        'overflow-y-auto show-scrollbar px-4 py-3',
                        items.length === 0
                            ? 'flex-1 min-h-0'
                            : 'shrink-0 max-h-[45%] border-b border-white/[0.06]'
                    )}
                >
                    <div
                        className={cn(
                            'grid items-center gap-2 h-9 px-3 text-xs font-medium text-ink-3 border-b border-white/[0.06]',
                            FOLDER_COLS
                        )}
                    >
                        <span>Tên thư mục ({subfolders.length})</span>
                        <span>Thư mục con</span>
                        <span>Số file</span>
                        <span className="text-right">Mở</span>
                    </div>
                    <div className="flex flex-col mt-1">
                        {subfolders.map((sf) => (
                            <button
                                key={sf.id}
                                type="button"
                                onClick={() => onSelectSubfolder(sf.id)}
                                className={cn(
                                    'grid items-center gap-2 h-12 px-3 rounded-lg border-b border-white/[0.04] last:border-b-0 hover:bg-white/[0.035] transition-colors cursor-pointer text-left',
                                    FOLDER_COLS
                                )}
                            >
                                <span className="flex items-center gap-2.5 min-w-0 pr-3">
                                    <AssetTile icon={FolderIcon} tone={assetToneOfBin(sf)} size="md" />
                                    <span className="text-sm font-medium truncate text-ink">{sf.name}</span>
                                    {sf.linkedPath ? (
                                        sf.isLinkValid === false ? (
                                            <span
                                                title={`Không tìm thấy: ${sf.linkedPath}`}
                                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#d6a24a] shrink-0"
                                            >
                                                <span className="size-1.5 rounded-full bg-[#d6a24a]" aria-hidden="true" />
                                                Mất link
                                            </span>
                                        ) : (
                                            <span
                                                title="Đã liên kết"
                                                className="inline-flex items-center shrink-0"
                                            >
                                                <span className="size-1.5 rounded-full bg-signal" aria-hidden="true" />
                                                <span className="sr-only">Đã liên kết</span>
                                            </span>
                                        )
                                    ) : (
                                        <span className="text-xs text-ink-3 shrink-0">Chưa link</span>
                                    )}
                                </span>
                                <span className="text-xs font-mono tabular-nums text-ink-3">
                                    {fmt(sf.children.length)} thư mục con
                                </span>
                                <span className="text-xs font-mono tabular-nums text-ink-3">
                                    {fmt(sf.totalCount)} media
                                </span>
                                <span className="flex justify-end text-ink-3">
                                    <AngleRightSmallIcon className="size-4" />
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Media Table */}
            {items.length > 0 && (
                <>
                    {/* Column Headers */}
                    <div
                        className={cn(
                            'grid items-center gap-1.5 h-9 px-4 text-xs font-medium text-ink-3 border-b border-white/[0.06] shrink-0',
                            FILE_COLS
                        )}
                    >
                        <span />
                        <button
                            type="button"
                            onClick={() => onSort('name')}
                            className="flex items-center gap-1 hover:text-ink transition-colors cursor-pointer text-left"
                        >
                            <span>Tên media</span>
                            <SortIndicator field="name" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('folder')}
                            className="flex items-center gap-1 hover:text-ink transition-colors cursor-pointer text-left"
                        >
                            <span>Thư mục</span>
                            <SortIndicator field="folder" />
                        </button>
                        <span className="truncate max-[1119px]:hidden">Đường dẫn</span>
                        <button
                            type="button"
                            onClick={() => onSort('created')}
                            className="flex items-center gap-1 hover:text-ink transition-colors cursor-pointer text-left"
                        >
                            <span>Ngày tạo</span>
                            <SortIndicator field="created" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('duration')}
                            className="flex items-center justify-end gap-1 hover:text-ink transition-colors cursor-pointer text-right"
                        >
                            <span>Thời lượng</span>
                            <SortIndicator field="duration" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('format')}
                            className="flex items-center gap-1 hover:text-ink transition-colors cursor-pointer text-left"
                        >
                            <span>Định dạng</span>
                            <SortIndicator field="format" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('size')}
                            className="flex items-center justify-end gap-1 hover:text-ink transition-colors cursor-pointer text-right"
                        >
                            <span>Dung lượng</span>
                            <SortIndicator field="size" />
                        </button>
                    </div>

                    {/* Virtualized Rows */}
                    <div
                        ref={scrollRef}
                        className="flex-1 min-h-0 overflow-y-auto show-scrollbar px-2 py-1"
                        onPointerMove={handleRowPointerMove}
                        onPointerUp={clearDrag}
                        onPointerCancel={clearDrag}
                    >
                        <div
                            style={{
                                height: `${virtualizer.getTotalSize()}px`,
                                width: '100%',
                                position: 'relative',
                            }}
                        >
                            {virtualizer.getVirtualItems().map((vRow) => {
                                const item = items[vRow.index]
                                const selected = selectedPaths.has(item.filePath)
                                const isActivePlaying = activeFilePath === item.filePath

                                return (
                                    <div
                                        key={item.filePath}
                                        style={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            width: '100%',
                                            height: `${vRow.size}px`,
                                            transform: `translateY(${vRow.start}px)`,
                                        }}
                                        onPointerDown={(e) => handleRowPointerDown(item, e)}
                                        onClick={(e) => onItemClick(item, vRow.index, e)}
                                        onContextMenu={(e) => {
                                            e.preventDefault()
                                            onItemContextMenu(item, e.clientX, e.clientY)
                                        }}
                                        onDoubleClick={() => onItemDoubleClick(item)}
                                        className={cn(
                                            'grid items-center gap-1.5 px-2 rounded-lg border transition-colors cursor-pointer select-none',
                                            FILE_COLS,
                                            selected
                                                ? 'bg-signal/[0.07] ring-1 ring-inset ring-signal/25 border-transparent text-ink'
                                                : isActivePlaying
                                                  ? 'bg-white/[0.05] border-white/[0.06] text-ink'
                                                  : 'border-transparent text-ink-2 hover:bg-white/[0.035]'
                                        )}
                                    >
                                        <Button
                                            isIconOnly
                                            size="sm"
                                            variant="light"
                                            onPress={() => onTogglePlayItem(item)}
                                            aria-label="Phát"
                                            className={cn(
                                                'size-8 min-w-8 rounded-md transition-colors',
                                                isActivePlaying
                                                    ? 'bg-signal/15 text-signal hover:bg-signal/20'
                                                    : ASSET_TINT[assetToneOfMedia(item.mediaType)]
                                            )}
                                        >
                                            {renderTypeIcon(item, isActivePlaying)}
                                        </Button>

                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-sm font-medium truncate text-ink">
                                                {item.fileName}
                                            </span>
                                            {item.musicalKeyLabel && (
                                                <span
                                                    title={`Gam: ${item.musicalKeyLabel}`}
                                                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.06] text-[11px] font-mono font-medium text-ink-2 shrink-0 tabular-nums"
                                                >
                                                    {item.musicalKeyLabel}
                                                </span>
                                            )}
                                            {item.isCloudOnly && (
                                                <span
                                                    title="File đang trên Cloud — bấm để tự động tải về và phát"
                                                    className="inline-flex items-center p-1 rounded bg-white/[0.05] text-ink-3 shrink-0"
                                                >
                                                    <Cloud className="size-3.5" />
                                                </span>
                                            )}
                                            {item.tags.slice(0, 2).map((tag) => (
                                                <span
                                                    key={tag}
                                                    className="inline-flex items-center h-6 px-2 rounded-md bg-white/[0.05] text-xs text-ink-2 shrink-0"
                                                >
                                                    {tag}
                                                </span>
                                            ))}
                                            {item.tags.length > 2 && (
                                                <span className="text-xs font-mono text-ink-3 shrink-0">
                                                    +{item.tags.length - 2}
                                                </span>
                                            )}
                                        </div>

                                        <span className="text-[13px] text-ink-3 truncate">
                                            {item.folderName}
                                        </span>

                                        <span
                                            title={item.filePath}
                                            className="font-mono text-xs text-ink-3 truncate max-[1119px]:hidden"
                                        >
                                            {item.filePath}
                                        </span>

                                        <span className="text-xs font-mono text-ink-3 tabular-nums truncate">
                                            {item.createdDateText}
                                        </span>

                                        <span className="text-xs font-mono text-ink-2 tabular-nums text-right">
                                            {item.durationText}
                                        </span>

                                        <span>
                                            <span className="inline-block px-1.5 py-0.5 text-[11px] font-mono rounded bg-white/[0.05] text-ink-3">
                                                {item.extension}
                                            </span>
                                        </span>

                                        <span className="text-xs font-mono text-ink-3 tabular-nums text-right">
                                            {item.fileSizeText}
                                        </span>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
