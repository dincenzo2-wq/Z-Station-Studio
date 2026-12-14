import { Button, cn, Input, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@heroui/react'
import { ArrowsRotate as ArrowsRotateIcon, Search as SearchIcon, TagSimple as TagSimpleIcon } from '@zappicon/react'
import { Download, Minus, Monitor, PanelLeft, Pin, Plus, Sparkles } from 'lucide-react'
import type { RefObject } from 'react'
import type { BreadcrumbSegment } from '../lib/types'
import { TIP } from './look/tip'

const ZOOM_PRESETS = [0.7, 0.75, 0.8, 0.9, 1.0, 1.15, 1.25, 1.4, 1.5]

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
        <header className="shrink-0 px-7 pt-5 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <Tooltip {...TIP} content="Ẩn / Hiện Sidebar (Ctrl+B)">
                        <Button
                            isIconOnly
                            size="sm"
                            variant="flat"
                            color={sidebarOpen ? 'default' : 'primary'}
                            onPress={onToggleSidebar}
                            aria-label="Toggle sidebar"
                            className="bg-white/[0.06]"
                        >
                            <PanelLeft className="size-4" />
                        </Button>
                    </Tooltip>
                    <div className="min-w-0">
                        <h1 className="text-xl font-semibold tracking-tight truncate">{title}</h1>
                        {breadcrumb.length > 1 ? (
                            <div className="flex items-center gap-1.5 text-small text-[#b3b3b3] mt-0.5 truncate">
                                {breadcrumb.map((seg, idx) => (
                                    <span key={seg.id ?? 'root'} className="flex items-center gap-1.5">
                                        {idx > 0 && <span className="text-[#8e8e8e]">/</span>}
                                        <button
                                            type="button"
                                            onClick={() => onSelectBreadcrumb(seg.id)}
                                            className="hover:text-white transition-colors cursor-pointer truncate max-w-[160px]"
                                        >
                                            {seg.name}
                                        </button>
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <p className="text-small text-[#b3b3b3] mt-0.5 truncate">
                                Quản lý SFX, nhạc nền, video &amp; kéo thả trực tiếp vào DaVinci Resolve / Premiere.
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-2.5">
                    <Input
                        ref={searchInputRef}
                        size="sm"
                        radius="full"
                        value={search}
                        onValueChange={onSearchChange}
                        placeholder="Tìm kiếm... (Ctrl+F)"
                        startContent={<SearchIcon className="size-4 text-[#b3b3b3]" />}
                        className="w-60"
                        classNames={{
                            inputWrapper:
                                'bg-[#1f1f1f] hover:bg-[#252525] shadow-[0_1px_0_rgb(18,18,18),inset_0_0_0_1px_rgba(124,124,124,0.35)]',
                            input: 'text-white placeholder:text-[#b3b3b3]',
                        }}
                        isClearable
                        onClear={() => onSearchChange('')}
                    />

                    {/* Multi-Resolution Display Scale / Zoom Popover */}
                    <Popover placement="bottom-end" offset={8}>
                        <PopoverTrigger>
                            <Button
                                size="sm"
                                radius="full"
                                variant="flat"
                                startContent={<Monitor className="size-3.5 text-[#1ed760]" />}
                                title="Tỷ lệ hiển thị (FHD / 2K / 4K) — Ctrl + / - / 0"
                                className="bg-[#1f1f1f] text-[#e5e5e5] hover:bg-[#282828] font-medium tabular-nums"
                            >
                                {isAuto ? `Auto · ${zoomPct}%` : `${zoomPct}%`}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[272px] p-3 bg-[#18181b] border border-white/[0.12] rounded-2xl shadow-2xl">
                            <div className="flex flex-col gap-2.5 w-full">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-white">
                                        Tỷ lệ hiển thị (Zoom)
                                    </span>
                                    <span className="text-[10.5px] font-medium text-[#a1a1aa] tabular-nums">
                                        {displayLabel || 'Màn hình hiện tại'}
                                        {displayDpiPercent > 0 ? ` · ${displayDpiPercent}%` : ''}
                                    </span>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => onSetDisplayScale('auto')}
                                    className={cn(
                                        'w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer',
                                        isAuto
                                            ? 'bg-[#1ed760]/15 border-[#1ed760]/45 text-[#1ed760]'
                                            : 'bg-white/[0.04] border-white/[0.08] text-[#d4d4d8] hover:bg-white/[0.08]'
                                    )}
                                >
                                    <span className="flex items-center gap-2 text-xs font-semibold">
                                        <Sparkles className="size-3.5 shrink-0" />
                                        <span>Tự động theo màn hình</span>
                                    </span>
                                    <span className="text-[10.5px] opacity-85 tabular-nums">
                                        {isAuto ? `${zoomPct}%` : 'Ctrl+0'}
                                    </span>
                                </button>

                                <div className="text-[10.5px] text-[#8c8c98] px-0.5">
                                    FHD → 75% • 2K → 100% • 4K → 120%–150%
                                </div>

                                <div className="grid grid-cols-3 gap-1.5">
                                    {ZOOM_PRESETS.map((z) => {
                                        const pct = Math.round(z * 100)
                                        const active = !isAuto && Math.abs(effectiveZoomFactor - z) < 0.015
                                        return (
                                            <button
                                                key={pct}
                                                type="button"
                                                onClick={() => onSetDisplayScale('manual', z)}
                                                className={cn(
                                                    'py-1.5 rounded-lg text-xs font-semibold tabular-nums border transition-colors cursor-pointer',
                                                    active
                                                        ? 'bg-[#1ed760] text-black border-[#1ed760]'
                                                        : 'bg-white/[0.04] text-[#d4d4d8] border-white/[0.07] hover:bg-white/[0.1] hover:text-white'
                                                )}
                                            >
                                                {pct}%
                                            </button>
                                        )
                                    })}
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.07]">
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onSetDisplayScale(
                                                    'manual',
                                                    Math.max(0.65, Math.round((effectiveZoomFactor - 0.05) * 20) / 20)
                                                )
                                            }
                                            title="Thu nhỏ 5% (Ctrl+-)"
                                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white cursor-pointer"
                                        >
                                            <Minus className="size-3.5" />
                                        </button>
                                        <span className="w-11 text-center text-xs font-bold text-white tabular-nums">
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
                                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white cursor-pointer"
                                        >
                                            <Plus className="size-3.5" />
                                        </button>
                                    </div>
                                    <span className="text-[10.5px] text-[#71717a]">Ctrl + / − / 0</span>
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>

                    <Tooltip {...TIP} content="Ghim cửa sổ luôn nổi trên DaVinci / Premiere">
                        <Button
                            size="sm"
                            radius="full"
                            variant="flat"
                            color={alwaysOnTop ? 'primary' : 'default'}
                            startContent={<Pin className="size-3.5" />}
                            onPress={onTogglePin}
                            className={!alwaysOnTop ? 'bg-[#1f1f1f] text-[#b3b3b3] hover:text-white' : 'font-bold'}
                        >
                            {alwaysOnTop ? 'Đang ghim' : 'Ghim'}
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Quét lại toàn bộ file mới từ thư viện">
                        <Button
                            size="sm"
                            radius="full"
                            variant="flat"
                            isLoading={rescanning}
                            startContent={!rescanning ? <ArrowsRotateIcon className="size-3.5 text-[#1ed760]" /> : undefined}
                            onPress={onRescan}
                            className="bg-[#1f1f1f] text-white hover:bg-[#282828]"
                        >
                            Quét lại
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Tải nhạc Spotify / YouTube / Artlist / Musicbed">
                        <Button
                            size="sm"
                            radius="full"
                            variant="flat"
                            startContent={<Download className="size-3.5 text-[#1ed760]" />}
                            onPress={onOpenDownloader}
                            className="bg-[#1f1f1f] text-white hover:bg-[#282828] font-medium"
                        >
                            Tải nhạc
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Sidebar Tag Nhanh (Ctrl+T)">
                        <Button
                            size="sm"
                            radius="full"
                            variant="flat"
                            color={quickTagOpen ? 'primary' : 'default'}
                            startContent={
                                <TagSimpleIcon
                                    className={`size-3.5 ${quickTagOpen ? 'text-black' : 'text-[#1ed760]'}`}
                                />
                            }
                            onPress={onToggleQuickTag}
                            className={!quickTagOpen ? 'bg-[#1f1f1f] text-white hover:bg-[#282828]' : 'font-bold'}
                        >
                            Tag Nhanh
                        </Button>
                    </Tooltip>
                </div>
            </div>
        </header>
    )
}
