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
import { MODAL_BASE, MODAL_CARD, MODAL_SUBTITLE, MODAL_TITLE } from '../look/modal'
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
            classNames={MODAL_BASE}
        >
            <ModalContent>
                <ModalHeader className="flex items-center gap-3">
                    <IconTile icon={HardDriveIcon} size="md" />
                    <div>
                        <div className={MODAL_TITLE}>Quản lý bộ nhớ đệm (cache)</div>
                        <div className={MODAL_SUBTITLE}>
                            Lưu trữ sóng âm waveform, khung hình video &amp; chỉ mục khởi động tức thì
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-4">
                    {/* Cache Location */}
                    <div className={`flex flex-col gap-2 p-3.5 ${MODAL_CARD}`}>
                        <div className="flex items-center justify-between gap-2">
                            <SectionTitle title="Vị trí thư mục cache" />
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.08] text-ink-2">
                                {stats?.isCustomDirectory ? 'Tùy chỉnh' : 'Mặc định (AppData)'}
                            </span>
                        </div>
                        <div
                            title={stats?.activeCacheDirectory}
                            className="text-xs font-mono text-[#e9ebee] bg-[#121316] px-3 py-2 rounded-lg truncate border border-white/10"
                        >
                            {stats?.activeCacheDirectory || 'Đang tải...'}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                            <Button
                                size="sm"
                                variant="flat"
                                radius="sm"
                                isDisabled={busy}
                                startContent={<FolderOpen className="size-3.5" />}
                                onPress={() => void handleChangeDir(true)}
                            >
                                Đổi thư mục...
                            </Button>
                            <Button
                                size="sm"
                                variant="flat"
                                radius="sm"
                                onPress={() => void invoke('cache:openDir')}
                            >
                                Mở Explorer
                            </Button>
                            {stats?.isCustomDirectory && (
                                <Button
                                    size="sm"
                                    variant="light"
                                    radius="sm"
                                    isDisabled={busy}
                                    startContent={<RotateCcw className="size-3.5" />}
                                    onPress={() => void handleChangeDir(false)}
                                >
                                    Về mặc định
                                </Button>
                            )}
                        </div>
                    </div>

                    {/* Storage Bar: waveform = audio hue, video scrub = video hue, index stays graphite */}
                    <div className={`flex flex-col gap-2.5 p-3.5 ${MODAL_CARD}`}>
                        <div className="flex items-baseline justify-between gap-3">
                            <SectionTitle title="Tổng dung lượng chiếm dụng" />
                            <span className="text-base font-semibold text-ink tabular-nums whitespace-nowrap">
                                {stats?.totalSizeText ?? '0 KB'}
                            </span>
                        </div>

                        <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden flex gap-0.5">
                            {wfPct > 0 && (
                                <div
                                    className="h-full bg-[#d946ef] rounded-l-full"
                                    style={{ width: `${wfPct}%` }}
                                />
                            )}
                            {vidPct > 0 && (
                                <div className="h-full bg-[#7c63ff]" style={{ width: `${vidPct}%` }} />
                            )}
                            {idxPct > 0 && (
                                <div
                                    className="h-full bg-[#7a8088] rounded-r-full"
                                    style={{ width: `${idxPct}%` }}
                                />
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 pt-1">
                            <div className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-white/[0.025]">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="size-2 rounded-full bg-[#d946ef] shrink-0" />
                                    <span className="font-medium text-ink">Sóng âm waveform</span>
                                    <span className="text-ink-2 font-mono text-[11px] tabular-nums truncate">
                                        {stats?.waveformFileCount ?? 0} file · {stats?.waveformSizeText ?? '0 KB'}
                                    </span>
                                </div>
                                <Button
                                    size="sm"
                                    variant="light"
                                    color="danger"
                                    radius="sm"
                                    isDisabled={busy}
                                    className="text-xs font-medium"
                                    onPress={() =>
                                        void handleClear(true, false, false, 'Cache Sóng âm')
                                    }
                                >
                                    Xóa
                                </Button>
                            </div>

                            <div className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-white/[0.025]">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="size-2 rounded-full bg-[#7c63ff] shrink-0" />
                                    <span className="font-medium text-ink">Ảnh &amp; scrub video</span>
                                    <span className="text-ink-2 font-mono text-[11px] tabular-nums truncate">
                                        {stats?.videoFileCount ?? 0} file · {stats?.videoSizeText ?? '0 KB'}
                                    </span>
                                </div>
                                <Button
                                    size="sm"
                                    variant="light"
                                    color="danger"
                                    radius="sm"
                                    isDisabled={busy}
                                    className="text-xs font-medium"
                                    onPress={() =>
                                        void handleClear(false, true, false, 'Cache Video Preview')
                                    }
                                >
                                    Xóa
                                </Button>
                            </div>

                            <div className="flex items-center justify-between text-xs px-2.5 py-2 rounded-lg bg-white/[0.025]">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="size-2 rounded-full bg-[#7a8088] shrink-0" />
                                    <span className="font-medium text-ink">Chỉ mục thư viện</span>
                                    <span className="text-ink-2 font-mono text-[11px] tabular-nums truncate">
                                        {stats?.indexEntryCount ?? 0} mục · {stats?.indexSizeText ?? '0 KB'}
                                    </span>
                                </div>
                                <Button
                                    size="sm"
                                    variant="light"
                                    color="danger"
                                    radius="sm"
                                    isDisabled={busy}
                                    className="text-xs font-medium"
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
                        radius="sm"
                        isLoading={busy}
                        startContent={<Trash2 className="size-3.5" />}
                        onPress={() => void handleClear(true, true, true, 'toàn bộ Cache')}
                    >
                        Xóa toàn bộ Cache
                    </Button>
                    <Button size="sm" variant="flat" radius="sm" onPress={onClose}>
                        Đóng
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
