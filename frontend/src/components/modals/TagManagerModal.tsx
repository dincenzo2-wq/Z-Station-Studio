import {
    Button,
    Input,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import { TagSimple as ZTagIcon } from '@zappicon/react'
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { TagSummary } from '../../lib/types'
import { toneButton } from '../look/buttons'
import { IconTile } from '../look/IconTile'

export function TagManagerModal({
    isOpen,
    onClose,
    allTags,
    onCreateTag,
    onRenameTag,
    onDeleteTag,
}: {
    isOpen: boolean
    onClose: () => void
    allTags: TagSummary[]
    onCreateTag: (name: string) => Promise<void>
    onRenameTag: (oldName: string, newName: string) => Promise<void>
    onDeleteTag: (name: string) => Promise<void>
}) {
    const [search, setSearch] = useState('')
    const [newTagName, setNewTagName] = useState('')
    const [editingTag, setEditingTag] = useState<string | null>(null)
    const [editValue, setEditValue] = useState('')
    const [busy, setBusy] = useState(false)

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
        } finally {
            setBusy(false)
        }
    }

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
                    <IconTile icon={ZTagIcon} tone="cyan" size="md" />
                    <div>
                        <div className="text-base font-semibold">Quản lý kho Tag</div>
                        <div className="text-xs font-normal text-default-500">
                            Tạo, đổi tên hàng loạt hoặc xóa tag trên toàn bộ thư viện ({allTags.length} tag)
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-3">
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
                    <div className="max-h-[340px] overflow-y-auto show-scrollbar flex flex-col gap-1.5 pr-1">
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
                                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] transition-colors"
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
                                                    <span className="text-[13px] font-medium truncate">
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
                                                        onPress={() => void onDeleteTag(t.name)}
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
