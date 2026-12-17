import { Button, cn, Input, Tooltip } from '@heroui/react'
import { ArrowsRotate as ArrowsRotateIcon, Search as SearchIcon, TagSimple as TagSimpleIcon } from '@zappicon/react'
import { Download, PanelLeft, Pin } from 'lucide-react'
import type { RefObject } from 'react'
import type { BreadcrumbSegment } from '../lib/types'
import { TIP } from './look/tip'

const HEADER_BUTTON =
    'h-8 px-3 text-xs font-medium bg-white/[0.04] text-ink-2 hover:bg-white/[0.08] hover:text-ink ring-1 ring-inset ring-white/[0.06] transition-colors'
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
    onSearchChange,
    onToggleSidebar,
    onTogglePin,
    onRescan,
    onToggleQuickTag,
    onOpenDownloader,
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
    onOpenDownloader: () => void
    onSelectBreadcrumb: (id: string | null) => void
}) {
    return (
        <header className="shrink-0 px-6 pt-4 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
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
                                'size-8 min-w-8 text-ink-2 hover:bg-white/[0.08] hover:text-ink ring-1 ring-inset ring-white/[0.06]',
                                !sidebarOpen && 'bg-white/[0.09] text-ink'
                            )}
                        >
                            <PanelLeft className="size-4" />
                        </Button>
                    </Tooltip>
                    <div className="min-w-0">
                        <h1 className="text-xl font-medium tracking-tight truncate text-ink">{title}</h1>
                        {breadcrumb.length > 1 ? (
                            <div className="flex items-center gap-1.5 text-[13px] leading-5 text-ink-2 mt-0.5 truncate">
                                {breadcrumb.map((seg, idx) => (
                                    <span key={seg.id ?? 'root'} className="flex items-center gap-1.5">
                                        {idx > 0 && <span className="text-ink-3">/</span>}
                                        <button
                                            type="button"
                                            onClick={() => onSelectBreadcrumb(seg.id)}
                                            className="hover:text-ink transition-colors cursor-pointer truncate max-w-[160px]"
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

                <div className="flex items-center gap-2">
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
                                'h-8 bg-white/[0.04] hover:bg-white/[0.07] data-[hover=true]:bg-white/[0.07] group-data-[focus=true]:bg-white/[0.07] shadow-none ring-1 ring-inset ring-white/[0.07]',
                            input: 'text-[13px] text-ink placeholder:text-ink-3',
                        }}
                        isClearable
                        onClear={() => onSearchChange('')}
                    />

                    <Tooltip {...TIP} content="Ghim cửa sổ luôn nổi trên DaVinci / Premiere">
                        <Button
                            size="sm"
                            radius="md"
                            variant="light"
                            startContent={
                                <Pin className={cn('size-3.5', alwaysOnTop ? 'text-signal' : 'text-ink-3')} />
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
                                !rescanning ? <ArrowsRotateIcon className="size-3.5 text-ink-3" /> : undefined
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
                            startContent={<Download className="size-3.5 text-ink-3" />}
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
                                    className={cn('size-3.5', quickTagOpen ? 'text-signal' : 'text-ink-3')}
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
