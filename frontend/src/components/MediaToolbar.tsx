import { Button, cn, Slider, Switch, Tooltip } from '@heroui/react'
import {
    ArrowsRotate as ArrowsRotateIcon,
    Bolt as BoltIcon,
    Check as CheckIcon,
    FolderPlus as FolderPlusIcon,
    Layout1 as Layout1Icon,
    Trash as TrashIcon,
} from '@zappicon/react'
import { List as ListIcon } from 'lucide-react'
import type { MediaType } from '../lib/types'
import { toneButton } from './look/buttons'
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
                <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/[0.05] border border-white/[0.07] text-xs font-semibold">
                    <StatusDot kind={filteredCount > 0 ? 'success' : 'idle'} />
                    <span className="tabular-nums">{countLabel}</span>
                </div>

                <Tooltip {...TIP} content="Tự động phát khi chọn file">
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.04] border border-white/[0.07] text-xs text-default-500">
                        <BoltIcon className="size-3.5 text-sky-400" />
                        <span>Auto</span>
                        <Switch
                            size="sm"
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
                            'h-7 min-w-0 px-2.5 text-xs font-medium',
                            allSelected
                                ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                                : 'bg-white/[0.05] text-default-500'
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
                        className="h-7 min-w-0 px-2.5 text-xs font-medium bg-white/[0.05] text-default-500"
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
                            startContent={<FolderPlusIcon className="size-3.5 text-sky-400" />}
                            className="h-7 min-w-0 px-2.5 text-xs font-medium bg-white/[0.07]"
                        >
                            Cho vào Bin ({selectedCount})
                        </Button>
                        <Button
                            size="sm"
                            variant="flat"
                            color="danger"
                            onPress={onDeleteSelection}
                            startContent={<TrashIcon className="size-3.5" />}
                            className="h-7 min-w-0 px-2.5 text-xs font-medium"
                        >
                            Xóa ({selectedCount})
                        </Button>
                    </>
                )}

                {/* Media Type Segmented Filter */}
                <div className="flex items-center p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.07]">
                    {MEDIA_TABS.map((t) => {
                        const active = mediaType === t.id
                        return (
                            <Button
                                key={t.id}
                                size="sm"
                                variant="flat"
                                onPress={() => onChangeMediaType(t.id)}
                                className={cn(
                                    'h-6 min-w-0 px-2.5 text-xs font-medium rounded-lg',
                                    active
                                        ? toneButton('blue')
                                        : 'bg-transparent text-default-500 hover:text-foreground'
                                )}
                            >
                                {t.label}
                            </Button>
                        )
                    })}
                </div>
            </div>

            {/* Right: Thumbnail Size Slider + View Mode Switcher */}
            <div className="flex items-center gap-2.5">
                {isThumbnailMode && (
                    <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/[0.04] border border-white/[0.07]">
                        <span className="text-xs text-default-500">Cỡ khung</span>
                        <Slider
                            size="sm"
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

                <div className="flex items-center p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.07]">
                    <Button
                        size="sm"
                        variant="flat"
                        startContent={<ListIcon className="size-3.5" />}
                        onPress={() => onChangeViewMode(false)}
                        className={cn(
                            'h-7 min-w-0 px-2.5 text-xs font-medium rounded-lg',
                            !isThumbnailMode
                                ? toneButton('blue')
                                : 'bg-transparent text-default-500 hover:text-foreground'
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
                            'h-7 min-w-0 px-2.5 text-xs font-medium rounded-lg',
                            isThumbnailMode
                                ? toneButton('blue')
                                : 'bg-transparent text-default-500 hover:text-foreground'
                        )}
                    >
                        Thumbnail
                    </Button>
                </div>
            </div>
        </div>
    )
}
