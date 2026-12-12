import {
    Button,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import { HardDrive as HardDriveIcon } from '@zappicon/react'
import { FolderOpen, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AppState, CacheStats } from '../../lib/types'
import { invoke } from '../../lib/bridge'
import { IconTile } from '../look/IconTile'
import { SectionTitle } from '../look/SectionTitle'
import { toastError, toastSuccess } from '../toast'

export function CacheManagerModal({
    isOpen,
    onClose,
    onAppStateUpdated,
}: {
    isOpen: boolean
    onClose: () => void
    onAppStateUpdated: (next: AppState) => void
}) {
    const [stats, setStats] = useState<CacheStats | null>(null)
    const [busy, setBusy] = useState(false)

    const loadStats = async () => {
        try {
            const s = await invoke<CacheStats>('cache:stats')
            setStats(s)
        } catch (err) {
            toastError('Không thể đọc thông tin Cache', String(err))
        }
    }

    useEffect(() => {
        if (isOpen) void loadStats()
    }, [isOpen])

    const handleClear = async (
        clearWaveform: boolean,
        clearVideo: boolean,
        clearIndex: boolean,
        label: string
    ) => {
        setBusy(true)
        try {
            const res = await invoke<{ appState: AppState; stats: CacheStats }>('cache:clear', {
                clearWaveform,
                clearVideo,
                clearIndex,
            })
            setStats(res.stats)
            onAppStateUpdated(res.appState)
            toastSuccess(`Đã dọn ${label}`)
        } catch (err) {
            toastError('Lỗi khi dọn Cache', String(err))
        } finally {
            setBusy(false)
        }
    }

    const handleChangeDir = async (browse: boolean) => {
        setBusy(true)
        try {
            const res = await invoke<{
                cancelled?: boolean
                success: boolean
                message: string
                appState: AppState
                stats: CacheStats
            }>('cache:changeDir', { browse, newDir: browse ? null : '', moveExisting: true })
            if (res.cancelled) return
            if (res.success) {
                setStats(res.stats)
                onAppStateUpdated(res.appState)
                toastSuccess(res.message || 'Đã đổi thư mục Cache')
            } else {
                toastError('Không thể đổi thư mục Cache', res.message)
            }
        } finally {
            setBusy(false)
        }
    }

    const total = Math.max(1, stats?.totalBytes ?? 0)
    const wfPct = stats && stats.totalBytes > 0 ? Math.max(4, (stats.waveformBytes / total) * 100) : 0
    const vidPct = stats && stats.totalBytes > 0 ? Math.max(4, (stats.videoBytes / total) * 100) : 0
    const idxPct = stats && stats.totalBytes > 0 ? Math.max(4, (stats.indexBytes / total) * 100) : 0

    return (
        <Modal
            isOpen={isOpen}
            onOpenChange={(open) => !open && onClose()}
            size="lg"
            backdrop="blur"
            classNames={{
                base: 'bg-[#1b1b1d] border border-white/[0.08] rounded-2xl text-foreground',
                header: 'border-b border-white/[0.08] py-4',
                footer: 'border-t border-white/[0.08] py-3',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center gap-3">
                    <IconTile icon={HardDriveIcon} tone="orange" size="md" />
                    <div>
                        <div className="text-base font-semibold text-white">Quản lý Bộ nhớ đệm (Cache)</div>
                        <div className="text-xs font-normal text-[#b3b3b3]">
                            Lưu trữ sóng âm Waveform, khung hình Video & chỉ mục khởi động tức thì
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-4">
                    {/* Cache Location */}
                    <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                        <div className="flex items-center justify-between gap-2">
                            <SectionTitle title="Vị trí thư mục Cache" />
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/[0.08] text-[#e5e5e5]">
                                {stats?.isCustomDirectory ? 'Tùy chỉnh' : 'Mặc định (AppData)'}
                            </span>
                        </div>
                        <div
                            title={stats?.activeCacheDirectory}
                            className="text-xs font-mono text-[#e5e5e5] bg-[#121212] px-3 py-2 rounded-lg truncate border border-white/10"
                        >
                            {stats?.activeCacheDirectory || 'Đang tải...'}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                            <Button
                                size="sm"
                                variant="flat"
                                radius="lg"
                                isDisabled={busy}
                                startContent={<FolderOpen className="size-3.5" />}
                                onPress={() => void handleChangeDir(true)}
                            >
                                Đổi thư mục...
                            </Button>
                            <Button
                                size="sm"
                                variant="flat"
                                radius="lg"
                                onPress={() => void invoke('cache:openDir')}
                            >
                                Mở Explorer
                            </Button>
                            {stats?.isCustomDirectory && (
                                <Button
                                    size="sm"
                                    variant="light"
                                    radius="lg"
                                    isDisabled={busy}
                                    startContent={<RotateCcw className="size-3.5" />}
                                    onPress={() => void handleChangeDir(false)}
                                >
                                    Về mặc định
                                </Button>
                            )}
                        </div>
                    </div>

                    {/* Storage Bar */}
                    <div className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                        <div className="flex items-baseline justify-between">
                            <SectionTitle title="Tổng dung lượng chiếm dụng" />
                            <span className="text-base font-bold text-foreground tabular-nums">
                                {stats?.totalSizeText ?? '0 KB'}
                            </span>
                        </div>

                        <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden flex gap-0.5">
                            {wfPct > 0 && (
                                <div
                                    className="h-full bg-[#1ed760] rounded-l-full"
                                    style={{ width: `${wfPct}%` }}
                                />
                            )}
                            {vidPct > 0 && (
                                <div className="h-full bg-violet-400" style={{ width: `${vidPct}%` }} />
                            )}
                            {idxPct > 0 && (
                                <div
                                    className="h-full bg-emerald-400 rounded-r-full"
                                    style={{ width: `${idxPct}%` }}
                                />
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 pt-1">
                            <div className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-white/[0.025]">
                                <div className="flex items-center gap-2">
                                    <span className="size-2.5 rounded-full bg-[#1ed760]" />
                                    <span className="font-medium">Sóng âm Waveform</span>
                                    <span className="text-default-500">
                                        ({stats?.waveformFileCount ?? 0} file • {stats?.waveformSizeText ?? '0 KB'})
                                    </span>
                                </div>
                                <Button
                                    size="sm"
                                    variant="light"
                                    color="danger"
                                    isDisabled={busy}
                                    onPress={() =>
                                        void handleClear(true, false, false, 'Cache Sóng âm')
                                    }
                                >
                                    Xóa
                                </Button>
                            </div>

                            <div className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-white/[0.025]">
                                <div className="flex items-center gap-2">
                                    <span className="size-2.5 rounded-full bg-violet-400" />
                                    <span className="font-medium">Ảnh & Scrub Video</span>
                                    <span className="text-default-500">
                                        ({stats?.videoFileCount ?? 0} file • {stats?.videoSizeText ?? '0 KB'})
                                    </span>
                                </div>
                                <Button
                                    size="sm"
                                    variant="light"
                                    color="danger"
                                    isDisabled={busy}
                                    onPress={() =>
                                        void handleClear(false, true, false, 'Cache Video Preview')
                                    }
                                >
                                    Xóa
                                </Button>
                            </div>

                            <div className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-white/[0.025]">
                                <div className="flex items-center gap-2">
                                    <span className="size-2.5 rounded-full bg-emerald-400" />
                                    <span className="font-medium">Chỉ mục Thư viện</span>
                                    <span className="text-default-500">
                                        ({stats?.indexEntryCount ?? 0} mục • {stats?.indexSizeText ?? '0 KB'})
                                    </span>
                                </div>
                                <Button
                                    size="sm"
                                    variant="light"
                                    color="danger"
                                    isDisabled={busy}
                                    onPress={() =>
                                        void handleClear(false, false, true, 'Chỉ mục Thư viện')
                                    }
                                >
                                    Xóa
                                </Button>
                            </div>
                        </div>
                    </div>
                </ModalBody>

                <ModalFooter className="flex items-center justify-between">
                    <Button
                        size="sm"
                        color="danger"
                        variant="flat"
                        radius="lg"
                        isLoading={busy}
                        startContent={<Trash2 className="size-3.5" />}
                        onPress={() => void handleClear(true, true, true, 'toàn bộ Cache')}
                    >
                        Xóa toàn bộ Cache
                    </Button>
                    <Button size="sm" variant="flat" radius="lg" onPress={onClose}>
                        Đóng
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
