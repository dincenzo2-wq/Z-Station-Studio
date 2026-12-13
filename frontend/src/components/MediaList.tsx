import { Button, Chip, cn } from '@heroui/react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
    AngleDownSmall as AngleDownSmallIcon,
    AngleRightSmall as AngleRightSmallIcon,
    AngleUpSmall as AngleUpSmallIcon,
    Folder as FolderIcon,
    Image as ImageIcon,
    LinkSimple as LinkSimpleIcon,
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

const ROW_HEIGHT = 46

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
            <AngleDownSmallIcon className="size-3.5 text-[#1ed760]" />
        ) : (
            <AngleUpSmallIcon className="size-3.5 text-[#1ed760]" />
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
            return <PauseIcon className="size-3.5 text-[#1ed760]" />
        }
        switch (item.mediaType) {
            case 'video':
                return <FilmIcon className="size-3.5 text-[#1ed760]" />
            case 'image':
                return <ImageIcon className="size-3.5 text-emerald-400" />
            case 'design':
                return <PenNibIcon className="size-3.5 text-violet-400" />
            default:
                return <PlayIcon className="size-3.5" />
        }
    }

    if (items.length === 0 && subfolders.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center flex-1 py-16 px-6 text-center">
                <IconTile icon={MusicIcon} tone="green" size="xl" className="mb-3" />
                <h2 className="text-base font-semibold">Không tìm thấy file phù hợp</h2>
                <p className="text-small text-[#b3b3b3] max-w-md mt-1.5">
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
                        'overflow-y-auto show-scrollbar p-4',
                        items.length === 0
                            ? 'flex-1 min-h-0'
                            : 'shrink-0 max-h-[45%] border-b border-white/[0.08]'
                    )}
                >
                    <div className="grid grid-cols-[minmax(200px,1fr)_140px_100px_48px] items-center px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#b3b3b3] border-b border-white/[0.06]">
                        <span>Tên thư mục ({subfolders.length})</span>
                        <span>Thư mục con</span>
                        <span>Số file</span>
                        <span className="text-right">Mở</span>
                    </div>
                    <div className="flex flex-col gap-1 mt-2">
                        {subfolders.map((sf) => (
                            <button
                                key={sf.id}
                                type="button"
                                onClick={() => onSelectSubfolder(sf.id)}
                                className="grid grid-cols-[minmax(200px,1fr)_140px_100px_48px] items-center px-3 py-2 rounded-xl bg-white/[0.02] hover:bg-white/[0.06] border border-transparent hover:border-white/[0.08] transition-colors cursor-pointer text-left"
                            >
                                <span className="flex items-center gap-2.5 min-w-0 pr-3">
                                    <FolderIcon className="size-4 text-[#1ed760] shrink-0" />
                                    <span className="text-small font-medium truncate text-white">{sf.name}</span>
                                    {sf.linkedPath ? (
                                        sf.isLinkValid === false ? (
                                            <span
                                                title={`Không tìm thấy: ${sf.linkedPath}`}
                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#ffa42b]/15 text-[#ffa42b] border border-[#ffa42b]/30 shrink-0"
                                            >
                                                Mất link
                                            </span>
                                        ) : (
                                            <LinkSimpleIcon className="size-3 text-[#1ed760] shrink-0" />
                                        )
                                    ) : (
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-white/[0.06] text-[#8e8e8e] shrink-0">
                                            Chưa link
                                        </span>
                                    )}
                                </span>
                                <span className="text-xs text-[#b3b3b3] tabular-nums">
                                    {sf.children.length} thư mục con
                                </span>
                                <span className="text-xs text-[#b3b3b3] tabular-nums">
                                    {sf.totalCount} media
                                </span>
                                <span className="flex justify-end text-[#b3b3b3]">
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
                    <div className="grid grid-cols-[36px_minmax(220px,1.2fr)_120px_minmax(180px,0.9fr)_122px_72px_68px_72px] items-center gap-2 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#b3b3b3] border-b border-white/[0.06] shrink-0">
                        <span />
                        <button
                            type="button"
                            onClick={() => onSort('name')}
                            className="flex items-center gap-1 hover:text-foreground cursor-pointer text-left"
                        >
                            <span>Tên file</span>
                            <SortIndicator field="name" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('folder')}
                            className="flex items-center gap-1 hover:text-foreground cursor-pointer text-left"
                        >
                            <span>Thư mục</span>
                            <SortIndicator field="folder" />
                        </button>
                        <span className="truncate">File Path</span>
                        <button
                            type="button"
                            onClick={() => onSort('created')}
                            className="flex items-center gap-1 hover:text-foreground cursor-pointer text-left"
                        >
                            <span>Ngày tạo</span>
                            <SortIndicator field="created" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('duration')}
                            className="flex items-center gap-1 hover:text-foreground cursor-pointer text-left"
                        >
                            <span>Thời lượng</span>
                            <SortIndicator field="duration" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('format')}
                            className="flex items-center gap-1 hover:text-foreground cursor-pointer text-left"
                        >
                            <span>Định dạng</span>
                            <SortIndicator field="format" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onSort('size')}
                            className="flex items-center justify-end gap-1 hover:text-foreground cursor-pointer text-right"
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
                                            'grid grid-cols-[36px_minmax(220px,1.2fr)_120px_minmax(180px,0.9fr)_122px_72px_68px_72px] items-center gap-2 px-2.5 rounded-xl border transition-colors cursor-pointer select-none',
                                            selected
                                                ? 'bg-[#1ed760]/12 border-[#1ed760]/40 text-white'
                                                : isActivePlaying
                                                  ? 'bg-[#252525] border-white/[0.08] text-[#1ed760]'
                                                  : 'border-transparent hover:bg-[#252525]/70'
                                        )}
                                    >
                                        <Button
                                            isIconOnly
                                            size="sm"
                                            variant="flat"
                                            onPress={() => onTogglePlayItem(item)}
                                            aria-label="Phát"
                                            className="size-7 min-w-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12]"
                                        >
                                            {renderTypeIcon(item, isActivePlaying)}
                                        </Button>

                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-small font-medium truncate">
                                                {item.fileName}
                                            </span>
                                            {item.musicalKeyLabel && (
                                                <span
                                                    title={`Gam: ${item.musicalKeyLabel}`}
                                                    className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#1ed760]/12 border border-[#1ed760]/30 text-[10px] font-bold text-[#1ed760] shrink-0 tabular-nums"
                                                >
                                                    {item.musicalKeyLabel}
                                                </span>
                                            )}
                                            {item.isCloudOnly && (
                                                <span
                                                    title="File đang trên Cloud — bấm để tự động tải về và phát"
                                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/[0.07] border border-white/10 text-[10px] font-medium text-[#cbcbcb] shrink-0"
                                                >
                                                    <Cloud className="size-3 text-[#1ed760]" />
                                                </span>
                                            )}
                                            {item.tags.slice(0, 2).map((tag) => (
                                                <Chip
                                                    key={tag}
                                                    size="sm"
                                                    variant="flat"
                                                    className="h-5 text-[11px] font-medium bg-[#1ed760]/15 border border-[#1ed760]/30 text-[#4ade80] shrink-0"
                                                >
                                                    {tag}
                                                </Chip>
                                            ))}
                                            {item.tags.length > 2 && (
                                                <span className="text-[11px] font-medium text-[#4ade80] shrink-0">
                                                    +{item.tags.length - 2}
                                                </span>
                                            )}
                                        </div>

                                        <span className="text-xs text-[#b3b3b3] truncate">
                                            {item.folderName}
                                        </span>

                                        <span
                                            title={item.filePath}
                                            className="font-mono text-[11px] text-[#9e9e9e] truncate"
                                        >
                                            {item.filePath}
                                        </span>

                                        <span className="text-xs text-[#b3b3b3] tabular-nums truncate">
                                            {item.createdDateText}
                                        </span>

                                        <span className="text-xs text-[#cbcbcb] tabular-nums">
                                            {item.durationText}
                                        </span>

                                        <span>
                                            <span className="inline-block px-1.5 py-0.5 text-[10.5px] font-semibold rounded bg-[#282828] border border-white/10 text-[#e5e5e5]">
                                                {item.extension}
                                            </span>
                                        </span>

                                        <span className="text-xs text-[#b3b3b3] tabular-nums text-right">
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
