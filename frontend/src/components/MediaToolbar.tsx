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
import { ASSET_DOT, type AssetTone } from './look/assetTone'
import { TIP } from './look/tip'

const fmt = (n: number) => n.toLocaleString('vi-VN')

const MEDIA_TABS: { id: MediaType; label: string; tone?: AssetTone }[] = [
    { id: 'all', label: 'Tất cả' },
    { id: 'audio', label: 'Audio', tone: 'magenta' },
    { id: 'video', label: 'Video', tone: 'violet' },
    { id: 'image', label: 'Ảnh', tone: 'orange' },
    { id: 'design', label: 'Design', tone: 'coral' },
]

const SEGMENTED = 'flex items-center h-8 p-0.5 rounded-lg bg-[#0f1113] ring-1 ring-inset ring-white/[0.06]'
const SEGMENT_ON = 'h-7 min-w-0 px-2.5 text-xs rounded-md bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] transition-colors'
const SEGMENT_OFF = 'h-7 min-w-0 px-2.5 text-xs rounded-md text-ink-3 hover:text-ink transition-colors'
const QUIET_BUTTON = 'h-8 min-w-0 px-2.5 text-xs font-medium rounded-md text-ink-2 hover:text-ink hover:bg-white/[0.04] transition-colors'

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
            ? `${fmt(subfolderCount)} thư mục · ${fmt(filteredCount)} media`
            : `${fmt(filteredCount)} media`

    return (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-4 py-2 border-b border-white/[0.06] shrink-0">
            {/* Left: Count + Selection / Refresh Actions */}
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-xs font-mono tabular-nums text-ink-3 whitespace-nowrap mr-0.5">
                    {countLabel}
                </span>

                <Tooltip {...TIP} content="Tự động phát khi chọn file">
                    <label className="flex items-center gap-1.5 h-8 px-1 text-xs text-ink-2">
                        <BoltIcon className="size-4 text-ink-3" />
                        <span>Auto</span>
                        <Switch
                            size="sm"
                            color="primary"
                            isSelected={autoPreview}
                            onValueChange={onToggleAutoPreview}
                            aria-label="Auto preview"
                        />
                    </label>
                </Tooltip>

                {filteredCount > 0 && (
                    <Button
                        size="sm"
                        variant="light"
                        radius="md"
                        onPress={onToggleSelectAll}
                        startContent={<CheckIcon className="size-4" />}
                        className={cn(
                            'h-8 min-w-0 px-2.5 text-xs font-medium rounded-md transition-colors',
                            allSelected
                                ? 'bg-white/[0.08] text-ink ring-1 ring-inset ring-white/[0.12]'
                                : 'text-ink-2 hover:text-ink hover:bg-white/[0.04]'
                        )}
                    >
                        {allSelected ? 'Bỏ chọn' : 'Chọn tất cả'}
                    </Button>
                )}

                <Tooltip {...TIP} content="Làm mới danh sách hiện tại (Ctrl+R / F5)">
                    <Button
                        size="sm"
                        variant="light"
                        radius="md"
                        onPress={onRefreshView}
                        startContent={<ArrowsRotateIcon className="size-4" />}
                        className={QUIET_BUTTON}
                    >
                        Làm mới
                    </Button>
                </Tooltip>

                {selectedCount > 0 && (
                    <>
                        <Button
                            size="sm"
                            variant="light"
                            radius="md"
                            onPress={onAddSelectionToBin}
                            startContent={<FolderPlusIcon className="size-4 text-ink-3" />}
                            className="h-8 min-w-0 px-2.5 text-xs font-medium rounded-md bg-white/[0.05] text-ink hover:bg-white/[0.08] ring-1 ring-inset ring-white/[0.06]"
                        >
                            Cho vào Bin ({selectedCount})
                        </Button>
                        <Button
                            size="sm"
                            variant="light"
                            radius="md"
                            onPress={onDeleteSelection}
                            startContent={<TrashIcon className="size-4" />}
                            className="h-8 min-w-0 px-2.5 text-xs font-medium rounded-md text-[#e5676c] hover:bg-[#e5676c]/10"
                        >
                            Xóa ({selectedCount})
                        </Button>
                    </>
                )}

                {/* Media Type Segmented Filter */}
                <div className={SEGMENTED}>
                    {MEDIA_TABS.map((t) => {
                        const active = mediaType === t.id
                        return (
                            <Button
                                key={t.id}
                                size="sm"
                                variant="light"
                                disableRipple
                                onPress={() => onChangeMediaType(t.id)}
                                className={cn(active ? SEGMENT_ON : SEGMENT_OFF, 'inline-flex items-center gap-1.5')}
                            >
                                {t.tone && (
                                    <span
                                        aria-hidden="true"
                                        className={cn('size-1.5 rounded-full shrink-0', ASSET_DOT[t.tone])}
                                    />
                                )}
                                {t.label}
                            </Button>
                        )
                    })}
                </div>

                {/* Piano Musical Key Filter Toggle */}
                <Tooltip {...TIP} content="Lọc âm thanh theo Gam / Thang âm bằng bàn phím Piano">
                    <Button
                        size="sm"
                        variant="light"
                        radius="md"
                        onPress={onTogglePiano}
                        startContent={<PianoIcon className="size-4" />}
                        className={cn(
                            'h-8 min-w-0 px-2.5 text-xs font-medium rounded-md ring-1 ring-inset transition-colors',
                            activeKeyLabel
                                ? 'bg-signal/[0.10] text-signal ring-signal/25'
                                : pianoOpen
                                  ? 'bg-[#25292e] text-ink ring-white/[0.10]'
                                  : 'text-ink-2 ring-white/[0.06] hover:text-ink hover:bg-white/[0.04]'
                        )}
                    >
                        {activeKeyLabel ? `Gam: ${activeKeyLabel}` : 'Lọc Gam'}
                    </Button>
                </Tooltip>
            </div>

            {/* Right: Thumbnail Size Slider + View Mode Switcher */}
            <div className="flex items-center gap-2 ml-auto">
                {isThumbnailMode && (
                    <div className="flex items-center gap-2 h-8 px-2 text-xs text-ink-3">
                        <span>Cỡ khung</span>
                        <Slider
                            size="sm"
                            color="foreground"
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

                <div className={SEGMENTED}>
                    <Button
                        size="sm"
                        variant="light"
                        disableRipple
                        startContent={<ListIcon className="size-4" />}
                        onPress={() => onChangeViewMode(false)}
                        className={cn(!isThumbnailMode ? SEGMENT_ON : SEGMENT_OFF, 'inline-flex items-center gap-1.5')}
                    >
                        Danh sách
                    </Button>
                    <Button
                        size="sm"
                        variant="light"
                        disableRipple
                        startContent={<Layout1Icon className="size-4" />}
                        onPress={() => onChangeViewMode(true)}
                        className={cn(isThumbnailMode ? SEGMENT_ON : SEGMENT_OFF, 'inline-flex items-center gap-1.5')}
                    >
                        Thumbnail
                    </Button>
                </div>
            </div>
        </div>
    )
}
