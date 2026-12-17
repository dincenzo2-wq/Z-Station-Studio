import { Button, cn, Input, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@heroui/react'
import { ArrowsRotate as ArrowsRotateIcon, Search as SearchIcon, TagSimple as TagSimpleIcon } from '@zappicon/react'
import { Download, Minus, Monitor, PanelLeft, Pin, Plus } from 'lucide-react'
import type { RefObject } from 'react'
import type { BreadcrumbSegment } from '../lib/types'
import { TIP } from './look/tip'

const ZOOM_PRESETS = [0.85, 0.9, 1.0, 1.1, 1.15, 1.25, 1.35, 1.5, 1.75]

const HEADER_BUTTON =
    'h-9 px-3 text-[13px] font-medium bg-white/[0.04] text-ink-2 hover:bg-white/[0.08] hover:text-ink ring-1 ring-inset ring-white/[0.06] transition-colors'
const HEADER_BUTTON_ACTIVE = 'bg-white/[0.09] text-ink ring-white/[0.14]'

export function HeaderBar({
    title,
    breadcrumb,
    search,
    searchInputRef,
    sidebarOpen,
    alwaysOnTop,
    quickTagOpen,
    rescanning,
    uiScaleMode,
    effectiveZoomFactor,
    displayLabel,
    displayDpiPercent,
    onSearchChange,
    onToggleSidebar,
    onTogglePin,
    onRescan,
    onToggleQuickTag,
    onOpenDownloader,
    onSelectBreadcrumb,
    onSetDisplayScale,
}: {
    title: string
    breadcrumb: BreadcrumbSegment[]
    search: string
    searchInputRef: RefObject<HTMLInputElement | null>
    sidebarOpen: boolean
    alwaysOnTop: boolean
    quickTagOpen: boolean
    rescanning: boolean
    uiScaleMode: 'auto' | 'manual'
    effectiveZoomFactor: number
    displayLabel: string
    displayDpiPercent: number
    onSearchChange: (val: string) => void
    onToggleSidebar: () => void
    onTogglePin: () => void
    onRescan: () => void
    onToggleQuickTag: () => void
    onOpenDownloader: () => void
    onSelectBreadcrumb: (id: string | null) => void
    onSetDisplayScale: (mode: 'auto' | 'manual', zoomFactor?: number) => void
}) {
    const zoomPct = Math.round((effectiveZoomFactor || 1) * 100)
    const isAuto = uiScaleMode !== 'manual'

    return (
        <header className="shrink-0 px-6 pt-4 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                <div className="flex items-center gap-3 min-w-0">
                    <Tooltip {...TIP} content="Ẩn / Hiện Sidebar (Ctrl+B)">
                        <Button
                            isIconOnly
                            size="sm"
                            radius="md"
                            variant="light"
                            onPress={onToggleSidebar}
                            aria-label="Toggle sidebar"
                            className={cn(
                                'size-9 min-w-9 text-ink-2 hover:bg-white/[0.08] hover:text-ink ring-1 ring-inset ring-white/[0.06]',
                                !sidebarOpen && 'bg-white/[0.09] text-ink'
                            )}
                        >
                            <PanelLeft className="size-4" />
                        </Button>
                    </Tooltip>
                    <div className="min-w-0">
                        <h1 className="text-[22px] leading-7 font-medium tracking-tight truncate text-ink">
                            {title}
                        </h1>
                        {breadcrumb.length > 1 ? (
                            <div className="flex items-center gap-1.5 text-[13px] leading-5 text-ink-2 mt-0.5 truncate">
                                {breadcrumb.map((seg, idx) => (
                                    <span key={seg.id ?? 'root'} className="flex items-center gap-1.5">
                                        {idx > 0 && <span className="text-ink-3">/</span>}
                                        <button
                                            type="button"
                                            onClick={() => onSelectBreadcrumb(seg.id)}
                                            className="hover:text-ink transition-colors cursor-pointer truncate max-w-[180px]"
                                        >
                                            {seg.name}
                                        </button>
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <p className="text-[13px] leading-5 text-ink-2 mt-0.5 truncate">
                                Quản lý SFX, nhạc nền, video và kéo thả trực tiếp vào DaVinci Resolve / Premiere
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Input
                        ref={searchInputRef}
                        size="sm"
                        radius="md"
                        value={search}
                        onValueChange={onSearchChange}
                        placeholder="Tìm kiếm (Ctrl+F)"
                        startContent={<SearchIcon className="size-4 text-ink-3" />}
                        className="w-60"
                        classNames={{
                            inputWrapper:
                                'h-9 bg-white/[0.04] hover:bg-white/[0.07] data-[hover=true]:bg-white/[0.07] group-data-[focus=true]:bg-white/[0.07] shadow-none ring-1 ring-inset ring-white/[0.07]',
                            input: 'text-sm text-ink placeholder:text-ink-3',
                        }}
                        isClearable
                        onClear={() => onSearchChange('')}
                    />

                    {/* Display scale: FHD stays at 100%, 2K/4K scale up with logical resolution */}
                    <Popover placement="bottom-end" offset={8}>
                        <PopoverTrigger>
                            <Button
                                size="sm"
                                radius="md"
                                variant="light"
                                startContent={<Monitor className="size-4 text-ink-3" />}
                                title="Tỷ lệ hiển thị (FHD / 2K / 4K) — Ctrl + / − / 0"
                                className={cn(HEADER_BUTTON, 'tabular-nums')}
                            >
                                {isAuto ? `Auto · ${zoomPct}%` : `${zoomPct}%`}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[292px] p-4 bg-surface border border-white/[0.08] rounded-xl shadow-[0_12px_32px_rgb(0_0_0/0.5)]">
                            <div className="flex flex-col gap-3 w-full">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[13px] font-medium text-ink">Tỷ lệ hiển thị</span>
                                    <span className="text-xs font-mono text-ink-3 tabular-nums">
                                        {displayLabel || 'Màn hình hiện tại'}
                                        {displayDpiPercent > 0 ? ` · ${displayDpiPercent}%` : ''}
                                    </span>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => onSetDisplayScale('auto')}
                                    className={cn(
                                        'w-full flex items-center justify-between h-9 px-3 rounded-lg border text-left text-[13px] transition-colors cursor-pointer',
                                        isAuto
                                            ? 'bg-signal/[0.08] border-signal/30 text-ink'
                                            : 'bg-white/[0.03] border-white/[0.07] text-ink-2 hover:bg-white/[0.06] hover:text-ink'
                                    )}
                                >
                                    <span className="flex items-center gap-2 font-medium">
                                        <Monitor className={cn('size-4', isAuto ? 'text-signal' : 'text-ink-3')} />
                                        <span>Tự động theo màn hình</span>
                                    </span>
                                    <span className="text-xs font-mono text-ink-3 tabular-nums">
                                        {isAuto ? `${zoomPct}%` : 'Ctrl+0'}
                                    </span>
                                </button>

                                <div className="text-xs text-ink-3">
                                    FHD 100% · 2K 115% · 4K 150%
                                </div>

                                <div className="grid grid-cols-3 gap-2">
                                    {ZOOM_PRESETS.map((z) => {
                                        const pct = Math.round(z * 100)
                                        const active = !isAuto && Math.abs(effectiveZoomFactor - z) < 0.015
                                        return (
                                            <button
                                                key={pct}
                                                type="button"
                                                onClick={() => onSetDisplayScale('manual', z)}
                                                className={cn(
                                                    'h-8 rounded-md text-xs font-mono font-medium tabular-nums border transition-colors cursor-pointer',
                                                    active
                                                        ? 'bg-signal/[0.10] text-signal border-signal/30'
                                                        : 'bg-white/[0.03] text-ink-2 border-white/[0.06] hover:bg-white/[0.06] hover:text-ink'
                                                )}
                                            >
                                                {pct}%
                                            </button>
                                        )
                                    })}
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onSetDisplayScale(
                                                    'manual',
                                                    Math.max(0.85, Math.round((effectiveZoomFactor - 0.05) * 20) / 20)
                                                )
                                            }
                                            title="Thu nhỏ 5% (Ctrl+-)"
                                            className="grid place-items-center size-8 rounded-md bg-white/[0.04] hover:bg-white/[0.08] ring-1 ring-inset ring-white/[0.06] text-ink-2 hover:text-ink cursor-pointer"
                                        >
                                            <Minus className="size-4" />
                                        </button>
                                        <span className="w-14 text-center text-sm font-mono font-medium text-ink tabular-nums">
                                            {zoomPct}%
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onSetDisplayScale(
                                                    'manual',
                                                    Math.min(1.75, Math.round((effectiveZoomFactor + 0.05) * 20) / 20)
                                                )
                                            }
                                            title="Phóng to 5% (Ctrl++)"
                                            className="grid place-items-center size-8 rounded-md bg-white/[0.04] hover:bg-white/[0.08] ring-1 ring-inset ring-white/[0.06] text-ink-2 hover:text-ink cursor-pointer"
                                        >
                                            <Plus className="size-4" />
                                        </button>
                                    </div>
                                    <span className="text-xs font-mono text-ink-3">Ctrl + / − / 0</span>
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>

                    <Tooltip {...TIP} content="Ghim cửa sổ luôn nổi trên DaVinci / Premiere">
                        <Button
                            size="sm"
                            radius="md"
                            variant="light"
                            startContent={
                                <Pin className={cn('size-4', alwaysOnTop ? 'text-signal' : 'text-ink-3')} />
                            }
                            onPress={onTogglePin}
                            className={cn(HEADER_BUTTON, alwaysOnTop && HEADER_BUTTON_ACTIVE)}
                        >
                            {alwaysOnTop ? 'Đang ghim' : 'Ghim'}
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Quét lại toàn bộ file mới từ thư viện">
                        <Button
                            size="sm"
                            radius="md"
                            variant="light"
                            isLoading={rescanning}
                            startContent={
                                !rescanning ? <ArrowsRotateIcon className="size-4 text-ink-3" /> : undefined
                            }
                            onPress={onRescan}
                            className={HEADER_BUTTON}
                        >
                            Quét lại
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Tải nhạc Spotify / YouTube / Artlist / Musicbed">
                        <Button
                            size="sm"
                            radius="md"
                            variant="light"
                            startContent={<Download className="size-4 text-ink-3" />}
                            onPress={onOpenDownloader}
                            className={HEADER_BUTTON}
                        >
                            Tải nhạc
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Sidebar Tag Nhanh (Ctrl+T)">
                        <Button
                            size="sm"
                            radius="md"
                            variant="light"
                            startContent={
                                <TagSimpleIcon
                                    className={cn('size-4', quickTagOpen ? 'text-signal' : 'text-ink-3')}
                                />
                            }
                            onPress={onToggleQuickTag}
                            className={cn(HEADER_BUTTON, quickTagOpen && HEADER_BUTTON_ACTIVE)}
                        >
                            Tag nhanh
                        </Button>
                    </Tooltip>
                </div>
            </div>
        </header>
    )
}
