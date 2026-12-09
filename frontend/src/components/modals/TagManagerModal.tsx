import {
    Button,
    Input,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
    Tab,
    Tabs,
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
    Sparkles,
    Trash2,
    X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { invoke } from '../../lib/bridge'
import type { AppState, TagFileStats, TagSummary } from '../../lib/types'
import { toneButton } from '../look/buttons'
import { IconTile } from '../look/IconTile'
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
}: {
    isOpen: boolean
    onClose: () => void
    allTags: TagSummary[]
    onCreateTag: (name: string) => Promise<void>
    onRenameTag: (oldName: string, newName: string) => Promise<void>
    onDeleteTag: (name: string) => Promise<void>
    onLibraryReloaded: (nextState: AppState) => void
}) {
    const [activeTab, setActiveTab] = useState<'tags' | 'file'>('tags')
    const [search, setSearch] = useState('')
    const [newTagName, setNewTagName] = useState('')
    const [editingTag, setEditingTag] = useState<string | null>(null)
    const [editValue, setEditValue] = useState('')
    const [busy, setBusy] = useState(false)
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
        }
    }, [isOpen])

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
            classNames={{
                base: 'bg-[#1b1b1d] border border-white/[0.08] rounded-2xl text-foreground',
                header: 'border-b border-white/[0.08] py-3.5',
                footer: 'border-t border-white/[0.08] py-3',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center justify-between gap-3 pr-10">
                    <div className="flex items-center gap-3 min-w-0">
                        <IconTile icon={ZTagIcon} tone="green" size="md" />
                        <div className="min-w-0">
                            <div className="text-base font-semibold">Quản lý Tag &amp; File Đồng bộ</div>
                            <div className="text-xs font-normal text-[#b3b3b3]">
                                {allTags.length} tag • Quản lý kho Tag và file sfx-settings-sync.json
                            </div>
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-3">
                    <Tabs
                        size="sm"
                        radius="full"
                        selectedKey={activeTab}
                        onSelectionChange={(k) => setActiveTab(k as 'tags' | 'file')}
                        classNames={{
                            tabList: 'bg-[#121212] border border-white/[0.07] p-1 w-full',
                            cursor: 'bg-[#1ed760]',
                            tab: 'h-7 text-xs font-medium',
                            tabContent:
                                'text-[#b3b3b3] group-data-[selected=true]:text-black group-data-[selected=true]:font-bold',
                        }}
                    >
                        <Tab key="tags" title={`Danh sách Tag (${allTags.length})`} />
                        <Tab
                            key="file"
                            title={
                                <span className="flex items-center gap-1.5">
                                    <FileJson2 className="size-3.5" />
                                    <span>File Tag &amp; Đồng bộ</span>
                                </span>
                            }
                        />
                    </Tabs>

                    {activeTab === 'tags' ? (
                        <div className="flex flex-col gap-3">
                            {/* Create New Tag Row */}
                            <div className="flex items-center gap-2">
                                <Input
                                    size="sm"
                                    variant="flat"
                                    radius="lg"
                                    value={newTagName}
                                    onValueChange={setNewTagName}
                                    onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
                                    placeholder="Nhập tên tag mới (VD: Cinematic, Whoosh, Overlay...)"
                                    classNames={{
                                        inputWrapper:
                                            'bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08]',
                                    }}
                                />
                                <Button
                                    size="sm"
                                    radius="lg"
                                    isDisabled={!newTagName.trim()}
                                    isLoading={busy}
                                    className={toneButton('blue')}
                                    startContent={<Plus className="size-4" />}
                                    onPress={() => void handleCreate()}
                                >
                                    Thêm Tag
                                </Button>
                            </div>

                            {/* Filter */}
                            <Input
                                size="sm"
                                variant="flat"
                                radius="lg"
                                value={search}
                                onValueChange={setSearch}
                                placeholder="Lọc danh sách tag..."
                                startContent={<Search className="size-3.5 text-default-400" />}
                                classNames={{
                                    inputWrapper: 'bg-white/[0.03] border border-white/[0.06]',
                                }}
                            />

                            {/* Tag List */}
                            <div className="max-h-[320px] overflow-y-auto show-scrollbar flex flex-col gap-1.5 pr-1">
                                {filtered.length === 0 ? (
                                    <div className="py-10 text-center text-xs text-default-500">
                                        Không tìm thấy tag nào.
                                    </div>
                                ) : (
                                    filtered.map((t) => {
                                        const isEditing = editingTag === t.name
                                        return (
                                            <div
                                                key={t.name}
                                                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] transition-colors"
                                            >
                                                {isEditing ? (
                                                    <div className="flex items-center gap-1.5 flex-1">
                                                        <Input
                                                            size="sm"
                                                            autoFocus
                                                            value={editValue}
                                                            onValueChange={setEditValue}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter')
                                                                    void handleCommitRename(t.name)
                                                                if (e.key === 'Escape') setEditingTag(null)
                                                            }}
                                                            classNames={{
                                                                inputWrapper: 'h-7 min-h-7 bg-black/40',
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
                                                            <span className="text-xs font-medium truncate">
                                                                {t.name}
                                                            </span>
                                                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-default-400 tabular-nums">
                                                                {t.count} file
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            <Button
                                                                isIconOnly
                                                                size="sm"
                                                                variant="light"
                                                                radius="lg"
                                                                title="Đổi tên tag"
                                                                onPress={() => {
                                                                    setEditingTag(t.name)
                                                                    setEditValue(t.name)
                                                                }}
                                                            >
                                                                <Pencil className="size-3.5 text-default-400" />
                                                            </Button>
                                                            <Button
                                                                isIconOnly
                                                                size="sm"
                                                                variant="light"
                                                                color="danger"
                                                                radius="lg"
                                                                title="Xóa tag khỏi toàn bộ thư viện"
                                                                onPress={async () => {
                                                                    await onDeleteTag(t.name)
                                                                    void loadFileStats()
                                                                }}
                                                            >
                                                                <Trash2 className="size-3.5 text-rose-400" />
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
                        <div className="flex flex-col gap-3.5">
                            {/* Active Sync File Card */}
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-2">
                                <div className="flex items-center justify-between gap-2">
                                    <SectionTitle title="File Tag đồng bộ đang dùng" />
                                    <span
                                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                            fileStats?.exists
                                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                                                : 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                                        }`}
                                    >
                                        {fileStats?.exists
                                            ? `Đang liên kết • ${fileStats.fileSizeText}`
                                            : 'Chưa tồn tại file'}
                                    </span>
                                </div>

                                <div className="text-xs font-mono text-default-300 bg-black/35 px-2.5 py-2 rounded-lg break-all border border-white/[0.05]">
                                    {fileStats?.filePath || 'Đang tải...'}
                                </div>

                                <div className="flex items-center justify-between text-[11px] text-default-500">
                                    <span>Cập nhật gần nhất: {fileStats?.lastModifiedText ?? '--'}</span>
                                    <span>{fileStats?.binCount ?? 0} Thư mục Bin</span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <Button
                                        size="sm"
                                        radius="lg"
                                        isLoading={busy}
                                        className={toneButton('blue')}
                                        startContent={!busy && <Link2 className="size-3.5" />}
                                        onPress={() => void handleLinkTagFile()}
                                    >
                                        Chọn / Liên kết File Tag...
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="lg"
                                        isDisabled={busy}
                                        startContent={<RefreshIcon className="size-3.5" />}
                                        onPress={() => void handleSyncNow()}
                                    >
                                        Đồng bộ ngay
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="lg"
                                        startContent={<FolderOpen className="size-3.5" />}
                                        onPress={() => void invoke('tagfile:openLocation')}
                                    >
                                        Mở vị trí file
                                    </Button>
                                </div>
                            </div>

                            {/* Stats Grid */}
                            <div className="grid grid-cols-4 gap-2.5">
                                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-[11px] text-default-500">Tag duy nhất</div>
                                    <div className="text-base font-bold mt-0.5 tabular-nums text-[#1ed760]">
                                        {fileStats?.uniqueTagCount ?? allTags.length}
                                    </div>
                                </div>
                                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-[11px] text-default-500">Đã gắn Tag</div>
                                    <div className="text-base font-bold mt-0.5 tabular-nums text-emerald-400">
                                        {fileStats?.taggedFileCount ?? 0}
                                    </div>
                                </div>
                                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-[11px] text-default-500">Chưa gắn Tag</div>
                                    <div className="text-base font-bold mt-0.5 tabular-nums text-amber-400">
                                        {fileStats?.untaggedFileCount ?? 0}
                                    </div>
                                </div>
                                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                                    <div className="text-[11px] text-default-500">Bản sao lưu</div>
                                    <div className="text-base font-bold mt-0.5 tabular-nums">
                                        {fileStats?.backupFileCount ?? 0}
                                    </div>
                                </div>
                            </div>

                            {/* Backup & Optimize Actions */}
                            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-2.5">
                                <SectionTitle title="Sao lưu & Tối ưu hóa dữ liệu" />
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="lg"
                                        isDisabled={busy}
                                        startContent={<Save className="size-3.5 text-emerald-400" />}
                                        onPress={() => void handleBackup(false)}
                                    >
                                        Sao lưu nhanh
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="lg"
                                        isDisabled={busy}
                                        startContent={<Download className="size-3.5 text-[#1ed760]" />}
                                        onPress={() => void handleBackup(true)}
                                    >
                                        Xuất ra JSON...
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        radius="lg"
                                        isDisabled={busy}
                                        startContent={<Sparkles className="size-3.5 text-violet-400" />}
                                        onPress={() => void handleOptimize()}
                                    >
                                        Tối ưu File Tag &amp; Index
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="light"
                                        radius="lg"
                                        startContent={<FolderOpen className="size-3.5" />}
                                        onPress={() => void invoke('tagfile:openBackupsDir')}
                                    >
                                        Mở thư mục Backup
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}
                </ModalBody>

                <ModalFooter>
                    <Button size="sm" variant="flat" radius="lg" onPress={onClose}>
                        Đóng
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
