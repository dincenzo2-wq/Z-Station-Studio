import { Button, cn, Slider, Switch, Tooltip } from '@heroui/react'
import {
    ArrowsRotate as ArrowsRotateIcon,
    Bolt as BoltIcon,
    Check as CheckIcon,
    FolderPlus as FolderPlusIcon,
    Layout1 as Layout1Icon,
    Trash as TrashIcon,
} from '@zappicon/react'
import { List as ListIcon, Piano as PianoIcon } from 'lucide-react'
import type { MediaType } from '../lib/types'
import { StatusDot } from './look/Status'
import { TIP } from './look/tip'

const MEDIA_TABS: { id: MediaType; label: string }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'audio', label: 'Audio' },
    { id: 'video', label: 'Video' },
    { id: 'image', label: 'Ảnh' },
    { id: 'design', label: 'Design' },
]

export function MediaToolbar({
    filteredCount,
    subfolderCount,
    selectedCount,
    allSelected,
    autoPreview,
    mediaType,
    isThumbnailMode,
    thumbSize,
    pianoOpen,
    activeKeyLabel,
    onTogglePiano,
    onToggleAutoPreview,
    onToggleSelectAll,
    onRefreshView,
    onAddSelectionToBin,
    onDeleteSelection,
    onChangeMediaType,
    onChangeThumbSize,
    onChangeViewMode,
}: {
    filteredCount: number
    subfolderCount: number
    selectedCount: number
    allSelected: boolean
    autoPreview: boolean
    mediaType: MediaType
    isThumbnailMode: boolean
    thumbSize: number
    pianoOpen: boolean
    activeKeyLabel: string | null
    onTogglePiano: () => void
    onToggleAutoPreview: (val: boolean) => void
    onToggleSelectAll: () => void
    onRefreshView: () => void
    onAddSelectionToBin: () => void
    onDeleteSelection: () => void
    onChangeMediaType: (t: MediaType) => void
    onChangeThumbSize: (size: number) => void
    onChangeViewMode: (thumb: boolean) => void
}) {
    const countLabel =
        subfolderCount > 0
            ? `${subfolderCount} Thư mục (${filteredCount} Media)`
            : `${filteredCount} Media`

    return (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 border-b border-default-200/60 dark:border-white/[0.07] shrink-0">
            {/* Left: Status Pill + Selection / Refresh Actions */}
            <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#1f1f1f] border border-white/[0.06] text-xs font-semibold">
                    <StatusDot kind={filteredCount > 0 ? 'success' : 'idle'} />
                    <span className="tabular-nums">{countLabel}</span>
                </div>

                <Tooltip {...TIP} content="Tự động phát khi chọn file">
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1f1f1f] border border-white/[0.06] text-xs text-[#b3b3b3]">
                        <BoltIcon className="size-3.5 text-[#1ed760]" />
                        <span>Auto</span>
                        <Switch
                            size="sm"
                            color="success"
                            isSelected={autoPreview}
                            onValueChange={onToggleAutoPreview}
                            aria-label="Auto preview"
                        />
                    </div>
                </Tooltip>

                {filteredCount > 0 && (
                    <Button
                        size="sm"
                        variant="flat"
                        onPress={onToggleSelectAll}
                        startContent={<CheckIcon className="size-3.5" />}
                        className={cn(
                            'h-7 min-w-0 px-3 text-xs font-semibold rounded-full',
                            allSelected
                                ? 'bg-[#1ed760]/20 text-[#1ed760] border border-[#1ed760]/40'
                                : 'bg-[#1f1f1f] text-[#b3b3b3] hover:text-white'
                        )}
                    >
                        {allSelected ? 'Bỏ chọn' : 'Chọn tất cả'}
                    </Button>
                )}

                <Tooltip {...TIP} content="Làm mới danh sách hiện tại (Ctrl+R / F5)">
                    <Button
                        size="sm"
                        variant="flat"
                        onPress={onRefreshView}
                        startContent={<ArrowsRotateIcon className="size-3.5" />}
                        className="h-7 min-w-0 px-3 text-xs font-medium rounded-full bg-[#1f1f1f] text-[#b3b3b3] hover:text-white"
                    >
                        Làm mới
                    </Button>
                </Tooltip>

                {selectedCount > 0 && (
                    <>
                        <Button
                            size="sm"
                            variant="flat"
                            onPress={onAddSelectionToBin}
                            startContent={<FolderPlusIcon className="size-3.5 text-[#1ed760]" />}
                            className="h-7 min-w-0 px-3 text-xs font-medium rounded-full bg-[#1f1f1f] text-white hover:bg-[#282828]"
                        >
                            Cho vào Bin ({selectedCount})
                        </Button>
                        <Button
                            size="sm"
                            variant="flat"
                            color="danger"
                            onPress={onDeleteSelection}
                            startContent={<TrashIcon className="size-3.5" />}
                            className="h-7 min-w-0 px-3 text-xs font-medium rounded-full"
                        >
                            Xóa ({selectedCount})
                        </Button>
                    </>
                )}

                {/* Media Type Segmented Filter */}
                <div className="flex items-center p-0.5 rounded-full bg-[#121212] border border-white/[0.06]">
                    {MEDIA_TABS.map((t) => {
                        const active = mediaType === t.id
                        return (
                            <Button
                                key={t.id}
                                size="sm"
                                variant="flat"
                                onPress={() => onChangeMediaType(t.id)}
                                className={cn(
                                    'h-6 min-w-0 px-3 text-xs rounded-full transition-colors',
                                    active
                                        ? 'bg-[#1ed760] text-black font-bold'
                                        : 'bg-transparent text-[#b3b3b3] hover:text-white font-medium'
                                )}
                            >
                                {t.label}
                            </Button>
                        )
                    })}
                </div>

                {/* Piano Musical Key Filter Toggle */}
                <Tooltip {...TIP} content="Lọc âm thanh theo Gam / Thang âm bằng bàn phím Piano">
                    <Button
                        size="sm"
                        variant="flat"
                        onPress={onTogglePiano}
                        startContent={<PianoIcon className="size-3.5" />}
                        className={cn(
                            'h-7 min-w-0 px-3 text-xs font-semibold rounded-full border transition-colors',
                            activeKeyLabel
                                ? 'bg-[#1ed760] text-black border-[#1ed760] font-bold'
                                : pianoOpen
                                  ? 'bg-[#1ed760]/15 text-[#1ed760] border-[#1ed760]/40'
                                  : 'bg-[#1f1f1f] text-[#b3b3b3] border-white/[0.06] hover:text-white'
                        )}
                    >
                        {activeKeyLabel ? `Gam: ${activeKeyLabel}` : 'Lọc Gam'}
                    </Button>
                </Tooltip>
            </div>

            {/* Right: Thumbnail Size Slider + View Mode Switcher */}
            <div className="flex items-center gap-2.5">
                {isThumbnailMode && (
                    <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-[#1f1f1f] border border-white/[0.06]">
                        <span className="text-xs text-[#b3b3b3]">Cỡ khung</span>
                        <Slider
                            size="sm"
                            color="success"
                            minValue={160}
                            maxValue={340}
                            step={10}
                            value={thumbSize}
                            onChange={(v) => onChangeThumbSize(Array.isArray(v) ? v[0] : v)}
                            className="w-24"
                            aria-label="Cỡ khung thumbnail"
                        />
                    </div>
                )}

                <div className="flex items-center p-0.5 rounded-full bg-[#121212] border border-white/[0.06]">
                    <Button
                        size="sm"
                        variant="flat"
                        startContent={<ListIcon className="size-3.5" />}
                        onPress={() => onChangeViewMode(false)}
                        className={cn(
                            'h-7 min-w-0 px-3 text-xs rounded-full transition-colors',
                            !isThumbnailMode
                                ? 'bg-[#1ed760] text-black font-bold'
                                : 'bg-transparent text-[#b3b3b3] hover:text-white font-medium'
                        )}
                    >
                        Danh sách
                    </Button>
                    <Button
                        size="sm"
                        variant="flat"
                        startContent={<Layout1Icon className="size-3.5" />}
                        onPress={() => onChangeViewMode(true)}
                        className={cn(
                            'h-7 min-w-0 px-3 text-xs rounded-full transition-colors',
                            isThumbnailMode
                                ? 'bg-[#1ed760] text-black font-bold'
                                : 'bg-transparent text-[#b3b3b3] hover:text-white font-medium'
                        )}
                    >
                        Thumbnail
                    </Button>
                </div>
            </div>
        </div>
    )
}
