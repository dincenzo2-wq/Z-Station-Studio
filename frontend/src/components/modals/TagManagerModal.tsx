import {
    Button,
    cn,
    Input,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import { ArrowsRotate as RefreshIcon, TagSimple as ZTagIcon } from '@zappicon/react'
import {
    Check,
    Download,
    FileJson2,
    FolderOpen,
    Link2,
    Pencil,
    Plus,
    Save,
    Search,
    Trash2,
    X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { invoke } from '../../lib/bridge'
import type { AppState, TagFileStats, TagSummary } from '../../lib/types'
import { toneButton } from '../look/buttons'
import { IconTile } from '../look/IconTile'
import { MODAL_BASE, MODAL_TITLE, MODAL_SUBTITLE } from '../look/modal'
import { SectionTitle } from '../look/SectionTitle'
import { toastError, toastSuccess } from '../toast'

export function TagManagerModal({
    isOpen,
    onClose,
    allTags,
    onCreateTag,
    onRenameTag,
    onDeleteTag,
    onLibraryReloaded,
    settingsSaveDelaySeconds,
    onSettingsSaveDelayChange,
}: {
    isOpen: boolean
    onClose: () => void
    allTags: TagSummary[]
    onCreateTag: (name: string) => Promise<void>
    onRenameTag: (oldName: string, newName: string) => Promise<void>
    onDeleteTag: (name: string) => Promise<void>
    onLibraryReloaded: (nextState: AppState) => void
    settingsSaveDelaySeconds: number
    onSettingsSaveDelayChange: (seconds: number) => Promise<void>
}) {
    const [activeTab, setActiveTab] = useState<'tags' | 'file'>('tags')
    const [search, setSearch] = useState('')
    const [newTagName, setNewTagName] = useState('')
    const [editingTag, setEditingTag] = useState<string | null>(null)
    const [editValue, setEditValue] = useState('')
    const [busy, setBusy] = useState(false)
    const [delayDraft, setDelayDraft] = useState(String(settingsSaveDelaySeconds))
    const [delayBusy, setDelayBusy] = useState(false)
    const [fileStats, setFileStats] = useState<TagFileStats | null>(null)

    const loadFileStats = async () => {
        try {
            const s = await invoke<TagFileStats>('tagfile:stats')
            setFileStats(s)
        } catch (err) {
            toastError('Không đọc được thông tin File Tag', String(err))
        }
    }

    useEffect(() => {
        if (isOpen) {
            void loadFileStats()
            setDelayDraft(String(settingsSaveDelaySeconds))
        }
    }, [isOpen, settingsSaveDelaySeconds])

    const handleApplySaveDelay = async (overrideSeconds?: number) => {
        const parsed = overrideSeconds !== undefined ? overrideSeconds : Number(delayDraft)
        if (!Number.isFinite(parsed)) {
            toastError('Thời gian không hợp lệ', 'Nhập số giây từ 0 đến 120.')
            return
        }
        const seconds = Math.max(0, Math.min(120, Math.round(parsed)))
        setDelayDraft(String(seconds))
        setDelayBusy(true)
        try {
            await onSettingsSaveDelayChange(seconds)
            toastSuccess(
                seconds > 0
                    ? `Đã đặt thời gian chờ ghi file: ${seconds} giây`
                    : 'Đã đặt ghi file setting ngay lập tức'
            )
        } catch (err) {
            toastError('Không lưu được thời gian ghi file', String(err))
        } finally {
            setDelayBusy(false)
        }
    }

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase()
        if (!q) return allTags
        return allTags.filter((t) => t.name.toLowerCase().includes(q))
    }, [allTags, search])

    const handleCreate = async () => {
        const trimmed = newTagName.trim()
        if (!trimmed) return
        setBusy(true)
        try {
            await onCreateTag(trimmed)
            setNewTagName('')
            void loadFileStats()
        } finally {
            setBusy(false)
        }
    }

    const handleCommitRename = async (oldName: string) => {
        const trimmed = editValue.trim()
        setEditingTag(null)
        if (!trimmed || trimmed === oldName) return
        setBusy(true)
        try {
            await onRenameTag(oldName, trimmed)
            void loadFileStats()
        } finally {
            setBusy(false)
        }
    }

    const handleLinkTagFile = async () => {
        setBusy(true)
        try {
            const res = await invoke<{
                cancelled?: boolean
                success: boolean
                message: string
                appState?: AppState
                stats?: TagFileStats
            }>('tagfile:link')
            if (res.cancelled) return
            if (res.stats) setFileStats(res.stats)
            if (res.success && res.appState) {
                onLibraryReloaded(res.appState)
                toastSuccess('Đã liên kết File Tag thành công')
            } else {
                toastError('Không thể liên kết File Tag', res.message)
            }
        } finally {
            setBusy(false)
        }
    }

    const handleBackup = async (saveAs: boolean) => {
        setBusy(true)
        try {
            const res = await invoke<{
                cancelled?: boolean
                success: boolean
                message: string
                stats?: TagFileStats
            }>('tagfile:backup', { saveAs })
            if (res.cancelled) return
            if (res.stats) setFileStats(res.stats)
            if (res.success) {
                toastSuccess(saveAs ? 'Đã xuất file JSON thành công' : 'Đã sao lưu File Tag an toàn')
            } else {
                toastError('Sao lưu thất bại', res.message)
            }
        } finally {
            setBusy(false)
        }
    }

    const handleOptimize = async () => {
        setBusy(true)
        try {
            const res = await invoke<{
                success: boolean
                message: string
                appState?: AppState
                stats?: TagFileStats
            }>('tagfile:optimize')
            if (res.stats) setFileStats(res.stats)
            if (res.success && res.appState) {
                onLibraryReloaded(res.appState)
                toastSuccess('Đã tối ưu File Tag & Chỉ mục thành công')
            } else {
                toastError('Tối ưu thất bại', res.message)
            }
        } finally {
            setBusy(false)
        }
    }

    const handleSyncNow = async () => {
        setBusy(true)
        try {
            const res = await invoke<{
                success: boolean
                message: string
                appState?: AppState
                stats?: TagFileStats
            }>('tagfile:syncNow')
            if (res.stats) setFileStats(res.stats)
            if (res.success && res.appState) {
                onLibraryReloaded(res.appState)
                toastSuccess('Đã đồng bộ dữ liệu từ File Tag')
            } else {
                toastError('Đồng bộ thất bại', res.message)
            }
        } finally {
            setBusy(false)
        }
    }

    return (
        <Modal
            isOpen={isOpen}
            onOpenChange={(open) => !open && onClose()}
            size="xl"
            backdrop="blur"
            classNames={MODAL_BASE}
        >
            <ModalContent>
                <ModalHeader className="flex items-center justify-between gap-3 pr-10">
                    <div className="flex items-center gap-3 min-w-0">
                        <IconTile icon={ZTagIcon} size="md" />
                        <div className="min-w-0">
                            <div className={MODAL_TITLE}>Quản lý tag &amp; file đồng bộ</div>
                            <div className={MODAL_SUBTITLE}>
                                {allTags.length} tag · Quản lý kho tag và file sfx-settings-sync.json
                            </div>
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-4">
                    <div
                        role="tablist"
                        aria-label="Quản lý tag"
                        className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#0f1113] ring-1 ring-inset ring-white/[0.06]"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'tags'}
                            onClick={() => setActiveTab('tags')}
                            className={cn(
                                'h-8 rounded-md text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5',
                                activeTab === 'tags'
                                    ? 'bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                    : 'text-ink-3 hover:text-ink'
                            )}
                        >
                            Danh sách tag ({allTags.length})
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'file'}
                            onClick={() => setActiveTab('file')}
                            className={cn(
                                'h-8 rounded-md text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5',
                                activeTab === 'file'
                                    ? 'bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                    : 'text-ink-3 hover:text-ink'
                            )}
                        >
                            <FileJson2 className="size-3.5" />
                            File tag &amp; đồng bộ
                        </button>
                    </div>

                    {activeTab === 'tags' ? (
                        <div className="flex flex-col gap-3">
                            {/* Create New Tag Row */}
                            <div className="flex items-center gap-2">
                                <Input
                                    size="sm"
                                    variant="flat"
                                    radius="sm"
                                    value={newTagName}
                                    onValueChange={setNewTagName}
                                    onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
                                    placeholder="Nhập tên tag mới..."
                                    classNames={{
                                        inputWrapper:
                                            'bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08]',
                                    }}
                                />
                                <Button
                                    size="sm"
                                    radius="sm"
                                    isDisabled={!newTagName.trim()}
                                    isLoading={busy}
                                    className={toneButton('blue')}
                                    startContent={<Plus className="size-4" />}
                                    onPress={() => void handleCreate()}
                                >
                                    Thêm tag
                                </Button>
                            </div>

                            {/* Filter */}
                            <Input
                                size="sm"
                                variant="flat"
                                radius="sm"
                                value={search}
                                onValueChange={setSearch}
                                placeholder="Lọc danh sách tag..."
                                startContent={<Search className="size-3.5 text-ink-3" />}
                                classNames={{
                                    inputWrapper: 'bg-white/[0.03] border border-white/[0.06]',
                                }}
                            />

                            {/* Tag List */}
                            <div className="max-h-[320px] overflow-y-auto show-scrollbar flex flex-col gap-1.5 pr-1">
                                {filtered.length === 0 ? (
                                    <div className="py-10 text-center text-xs text-ink-2">
                                        Không tìm thấy tag nào.
                                    </div>
                                ) : (
                                    filtered.map((t) => {
                                        const isEditing = editingTag === t.name
                                        return (
                                            <div
                                                key={t.name}
                                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] transition-colors"
                                            >
                                                {isEditing ? (
                                                    <div className="flex items-center gap-1.5 flex-1">
                                                        <Input
                                                            size="sm"
                                                            radius="sm"
                                                            autoFocus
                                                            value={editValue}
                                                            onValueChange={setEditValue}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter')
                                                                    void handleCommitRename(t.name)
                                                                if (e.key === 'Escape') setEditingTag(null)
                                                            }}
                                                            classNames={{
                                                                inputWrapper: 'h-7 min-h-7 bg-black/40 border border-white/[0.08]',
                                                            }}
                                                        />
                                                        <Button
                                                            isIconOnly
                                                            size="sm"
                                                            color="primary"
                                                            variant="flat"
                                                            onPress={() => void handleCommitRename(t.name)}
                                                        >
                                                            <Check className="size-3.5" />
                                                        </Button>
                                                        <Button
                                                            isIconOnly
                                                            size="sm"
                                                            variant="light"
                                                            onPress={() => setEditingTag(null)}
                                                        >
                                                            <X className="size-3.5" />
                                                        </Button>
                                                    </div>
                                                ) : (
                                                    <>
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <span className="text-[13px] font-medium text-ink truncate">
                                                                {t.name}
                                                            </span>
                                                            <span className="text-[11px] font-mono text-ink-3 tabular-nums shrink-0">
                                                                {t.count} file
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            <Button
                                                                isIconOnly
                                                                size="sm"
                                                                variant="light"
                                                                radius="sm"
                                                                title="Đổi tên tag"
                                                                onPress={() => {
                                                                    setEditingTag(t.name)
                                                                    setEditValue(t.name)
                                                                }}
                                                            >
                                                                <Pencil className="size-3.5 text-ink-3" />
                                                            </Button>
                                                            <Button
                                                                isIconOnly
                                                                size="sm"
                                                                variant="light"
                                                                color="danger"
                                                                radius="sm"
                                                                title="Xóa tag khỏi toàn bộ thư viện"
                                                                onPress={async () => {
                                                                    await onDeleteTag(t.name)
                                                                    void loadFileStats()
                                                                }}
                                                            >
                                                                <Trash2 className="size-3.5 text-[#e5676c]" />
                                                            </Button>
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        )
                                    })
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-4">
                            {/* Active Sync File Card */}
                            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-3">
                                <div className="flex items-center justify-between gap-2">
                                    <SectionTitle title="File tag đồng bộ đang dùng" />
                                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-2 tabular-nums">
                                        <span
                                            className={cn(
                                                'size-1.5 rounded-full shrink-0',
                                                fileStats?.exists ? 'bg-[#4cc38a]' : 'bg-[#d6a24a]'
                                            )}
                                        />
                                        {fileStats?.exists
                                            ? `Đang liên kết · ${fileStats.fileSizeText}`
                                            : 'Chưa tồn tại file'}
                                    </span>
                                </div>

                                <div className="text-xs font-mono text-ink-2 bg-canvas px-3 py-2 rounded-lg break-words border border-white/[0.06]">
                                    {fileStats?.filePath || 'Đang tải...'}
                                </div>

                                <div className="flex items-center justify-between text-xs text-ink-2">
                                    <span>Cập nhật gần nhất: {fileStats?.lastModifiedText ?? '--'}</span>
                                    <span>{fileStats?.binCount ?? 0} thư mục Bin</span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <Button
                                        size="sm"
                                        radius="sm"
                                        isLoading={busy}
                                        className={toneButton('blue')}
                                        startContent={!busy && <Link2 className="size-3.5" />}
                                        onPress={() => void handleLinkTagFile()}
                                    >
                                        Chọn / liên kết file tag...
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="sm"
                                        isDisabled={busy}
                                        startContent={<RefreshIcon className="size-3.5" />}
                                        onPress={() => void handleSyncNow()}
                                    >
                                        Đồng bộ ngay
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="sm"
                                        startContent={<FolderOpen className="size-3.5" />}
                                        onPress={() => void invoke('tagfile:openLocation')}
                                    >
                                        Mở vị trí file
                                    </Button>
                                </div>
                            </div>

                            {/* Settings save debounce delay */}
                            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-3">
                                <div className="flex items-center justify-between gap-2">
                                    <SectionTitle title="Thời gian chờ ghi file cài đặt" />
                                    <span className="text-xs text-ink-3">
                                        Gộp thay đổi liên tiếp để giảm lag
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Input
                                        aria-label="Thời gian chờ ghi file cài đặt (giây)"
                                        type="number"
                                        min={0}
                                        max={120}
                                        size="sm"
                                        radius="sm"
                                        value={delayDraft}
                                        onValueChange={setDelayDraft}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') void handleApplySaveDelay()
                                        }}
                                        className="w-28"
                                        endContent={
                                            <span className="text-xs text-ink-3">giây</span>
                                        }
                                        classNames={{
                                            inputWrapper:
                                                'bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08]',
                                            input: 'text-[13px] font-medium text-ink tabular-nums',
                                        }}
                                    />
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="sm"
                                        isLoading={delayBusy}
                                        onPress={() => void handleApplySaveDelay()}
                                    >
                                        Áp dụng
                                    </Button>
                                    <div className="flex items-center gap-1">
                                        {[1, 2, 5, 10, 30].map((s) => (
                                            <button
                                                key={s}
                                                type="button"
                                                disabled={delayBusy}
                                                onClick={() => void handleApplySaveDelay(s)}
                                                className={cn(
                                                    'h-7 px-2 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer disabled:opacity-50',
                                                    settingsSaveDelaySeconds === s
                                                        ? 'bg-[#25292e] text-ink border-white/[0.10] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                                        : 'bg-white/[0.03] text-ink-2 border-white/[0.06] hover:bg-white/[0.06] hover:text-ink'
                                                )}
                                            >
                                                {s}s
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="text-xs text-ink-3 leading-relaxed">
                                    Gắn tag hoặc đổi cài đặt sẽ được gom lại và ghi một lần vào file
                                    đồng bộ sau{' '}
                                    <span className="text-ink-2 font-medium">
                                        {settingsSaveDelaySeconds} giây
                                    </span>
                                    . Ứng dụng luôn ghi ngay khi đóng; đặt 0 để ghi ngay (có thể lag
                                    khi gắn nhiều tag).
                                </div>
                            </div>

                            {/* Stats Grid */}
                            <div className="grid grid-cols-4 gap-3">
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-xs text-ink-2">Tag duy nhất</div>
                                    <div className="text-base font-medium mt-1 tabular-nums text-ink">
                                        {(fileStats?.uniqueTagCount ?? allTags.length).toLocaleString(
                                            'vi-VN'
                                        )}
                                    </div>
                                </div>
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-xs text-ink-2">Đã gắn tag</div>
                                    <div className="text-base font-medium mt-1 tabular-nums text-ink">
                                        {(fileStats?.taggedFileCount ?? 0).toLocaleString('vi-VN')}
                                    </div>
                                </div>
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-xs text-ink-2">Chưa gắn tag</div>
                                    <div className="text-base font-medium mt-1 tabular-nums text-ink">
                                        {(fileStats?.untaggedFileCount ?? 0).toLocaleString('vi-VN')}
                                    </div>
                                </div>
                                <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-xs text-ink-2">Bản sao lưu</div>
                                    <div className="text-base font-medium mt-1 tabular-nums text-ink">
                                        {(fileStats?.backupFileCount ?? 0).toLocaleString('vi-VN')}
                                    </div>
                                </div>
                            </div>

                            {/* Backup & Optimize Actions */}
                            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-3">
                                <SectionTitle title="Sao lưu &amp; tối ưu dữ liệu" />
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="sm"
                                        isDisabled={busy}
                                        startContent={<Save className="size-3.5" />}
                                        onPress={() => void handleBackup(false)}
                                    >
                                        Sao lưu nhanh
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="sm"
                                        isDisabled={busy}
                                        startContent={<Download className="size-3.5" />}
                                        onPress={() => void handleBackup(true)}
                                    >
                                        Xuất ra JSON...
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="sm"
                                        isDisabled={busy}
                                        startContent={<RefreshIcon className="size-3.5" />}
                                        onPress={() => void handleOptimize()}
                                    >
                                        Tối ưu file tag &amp; index
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="light"
                                        radius="sm"
                                        startContent={<FolderOpen className="size-3.5 text-ink-3" />}
                                        onPress={() => void invoke('tagfile:openBackupsDir')}
                                    >
                                        Mở thư mục backup
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}
                </ModalBody>

                <ModalFooter>
                    <Button size="sm" variant="flat" radius="sm" onPress={onClose}>
                        Đóng
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
