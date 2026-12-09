import { Button, Input, Tooltip } from '@heroui/react'
import { ArrowsRotate as ArrowsRotateIcon, Search as SearchIcon, TagSimple as TagSimpleIcon } from '@zappicon/react'
import { PanelLeft, Pin } from 'lucide-react'
import type { RefObject } from 'react'
import type { BreadcrumbSegment } from '../lib/types'
import { TIP } from './look/tip'

export function HeaderBar({
    title,
    breadcrumb,
    search,
    searchInputRef,
    sidebarOpen,
    alwaysOnTop,
    quickTagOpen,
    rescanning,
    onSearchChange,
    onToggleSidebar,
    onTogglePin,
    onRescan,
    onToggleQuickTag,
    onSelectBreadcrumb,
}: {
    title: string
    breadcrumb: BreadcrumbSegment[]
    search: string
    searchInputRef: RefObject<HTMLInputElement | null>
    sidebarOpen: boolean
    alwaysOnTop: boolean
    quickTagOpen: boolean
    rescanning: boolean
    onSearchChange: (val: string) => void
    onToggleSidebar: () => void
    onTogglePin: () => void
    onRescan: () => void
    onToggleQuickTag: () => void
    onSelectBreadcrumb: (id: string | null) => void
}) {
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
                            <div className="flex items-center gap-1.5 text-small text-default-500 mt-0.5 truncate">
                                {breadcrumb.map((seg, idx) => (
                                    <span key={seg.id ?? 'root'} className="flex items-center gap-1.5">
                                        {idx > 0 && <span className="text-default-400">/</span>}
                                        <button
                                            type="button"
                                            onClick={() => onSelectBreadcrumb(seg.id)}
                                            className="hover:text-foreground transition-colors cursor-pointer truncate max-w-[160px]"
                                        >
                                            {seg.name}
                                        </button>
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <p className="text-small text-default-500 mt-0.5 truncate">
                                Quản lý SFX, nhạc nền, video &amp; kéo thả trực tiếp vào DaVinci Resolve / Premiere.
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-2.5">
                    <Input
                        ref={searchInputRef}
                        size="sm"
                        value={search}
                        onValueChange={onSearchChange}
                        placeholder="Tìm kiếm... (Ctrl+F)"
                        startContent={<SearchIcon className="size-4 text-default-400" />}
                        className="w-56"
                        isClearable
                        onClear={() => onSearchChange('')}
                    />

                    <Tooltip {...TIP} content="Ghim cửa sổ luôn nổi trên DaVinci / Premiere">
                        <Button
                            size="sm"
                            variant="flat"
                            color={alwaysOnTop ? 'primary' : 'default'}
                            startContent={<Pin className="size-3.5" />}
                            onPress={onTogglePin}
                        >
                            {alwaysOnTop ? 'Đang ghim' : 'Ghim'}
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Quét lại toàn bộ file mới từ thư viện">
                        <Button
                            size="sm"
                            variant="flat"
                            isLoading={rescanning}
                            startContent={!rescanning ? <ArrowsRotateIcon className="size-3.5 text-sky-400" /> : undefined}
                            onPress={onRescan}
                        >
                            Quét lại
                        </Button>
                    </Tooltip>

                    <Tooltip {...TIP} content="Sidebar Tag Nhanh (Ctrl+T)">
                        <Button
                            size="sm"
                            variant="flat"
                            color={quickTagOpen ? 'primary' : 'default'}
                            startContent={<TagSimpleIcon className="size-3.5 text-sky-400" />}
                            onPress={onToggleQuickTag}
                        >
                            Tag Nhanh
                        </Button>
                    </Tooltip>
                </div>
            </div>
        </header>
    )
}
