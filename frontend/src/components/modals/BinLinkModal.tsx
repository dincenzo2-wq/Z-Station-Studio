import {
    Button,
    Input,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
    Switch,
} from '@heroui/react'
import { ArrowsRotate as RefreshIcon, Folder as FolderIcon } from '@zappicon/react'
import { AlertTriangle, FolderOpen, Sparkles, Unlink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { invoke } from '../../lib/bridge'
import type { BinNode } from '../../lib/types'
import { toneButton } from '../look/buttons'
import { IconTile } from '../look/IconTile'

export function BinLinkModal({
    bin,
    onClose,
    onSave,
    onUnlink,
    onSyncNow,
    onSmartRelinkChildren,
}: {
    bin: BinNode | null
    onClose: () => void
    onSave: (id: string, name: string, linkedPath: string | null, autoSync: boolean) => Promise<void>
    onUnlink: (id: string) => Promise<void>
    onSyncNow: (id: string) => Promise<void>
    onSmartRelinkChildren?: (parentBinId: string) => Promise<void>
}) {
    const [name, setName] = useState('')
    const [linkedPath, setLinkedPath] = useState('')
    const [autoSync, setAutoSync] = useState(true)
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        if (bin) {
            setName(bin.name)
            setLinkedPath(bin.linkedPath ?? '')
            setAutoSync(bin.autoSync)
        }
    }, [bin])

    const handleBrowse = async () => {
        const res = await invoke<{ cancelled?: boolean; path?: string | null }>(
            'bin:pickFolderDialog',
            { initialPath: linkedPath || undefined }
        )
        if (!res.cancelled && res.path) {
            setLinkedPath(res.path)
        }
    }

    const handleSave = async () => {
        if (!bin) return
        setBusy(true)
        try {
            await onSave(
                bin.id,
                name.trim() || bin.name,
                linkedPath.trim() ? linkedPath.trim() : null,
                autoSync
            )
            onClose()
        } finally {
            setBusy(false)
        }
    }

    return (
        <Modal
            isOpen={Boolean(bin)}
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
                    <IconTile icon={FolderIcon} tone="green" size="md" />
                    <div>
                        <div className="text-base font-semibold">Cài đặt & Liên kết Thư mục Bin</div>
                        <div className="text-xs font-normal text-default-500">
                            Liên kết Bin với thư mục trên ổ đĩa để đồng bộ file mới chỉ với 1 click
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-4">
                    {bin?.linkedPath && bin.isLinkValid === false && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-[#ffa42b]/35 bg-[#ffa42b]/12 px-3.5 py-2.5 text-[12px] text-[#ffa42b]">
                            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                            <div>
                                <div className="font-semibold">
                                    Không tìm thấy thư mục liên kết trên ổ đĩa
                                </div>
                                <div className="text-[11px] opacity-90 mt-0.5">
                                    Thư mục có thể đã bị đổi tên, di chuyển hoặc ổ đĩa chưa được kết nối. Hãy bấm <strong>Chọn...</strong> để Relink lại đường dẫn mới.
                                </div>
                            </div>
                        </div>
                    )}

                    <Input
                        label="Tên hiển thị của Bin"
                        labelPlacement="outside"
                        size="sm"
                        radius="lg"
                        value={name}
                        onValueChange={setName}
                        classNames={{
                            inputWrapper: 'bg-white/[0.05] border border-white/[0.08]',
                        }}
                    />

                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs text-default-400">
                            Đường dẫn thư mục ổ đĩa liên kết
                        </label>
                        <div className="flex items-center gap-2">
                            <Input
                                size="sm"
                                radius="lg"
                                value={linkedPath}
                                onValueChange={setLinkedPath}
                                placeholder="Chưa liên kết thư mục ổ đĩa..."
                                classNames={{
                                    inputWrapper: 'bg-white/[0.05] border border-white/[0.08]',
                                    input: 'font-mono text-xs',
                                }}
                            />
                            <Button
                                size="sm"
                                variant="flat"
                                radius="lg"
                                startContent={<FolderOpen className="size-3.5" />}
                                onPress={() => void handleBrowse()}
                            >
                                Chọn...
                            </Button>
                        </div>
                    </div>

                    <div className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                        <div>
                            <div className="text-xs font-medium">Bật đồng bộ tự động (Auto-Sync)</div>
                            <div className="text-[11px] text-default-500">
                                Tự động quét bổ sung file mới khi nhấn Làm mới hoặc Đồng bộ
                            </div>
                        </div>
                        <Switch size="sm" isSelected={autoSync} onValueChange={setAutoSync} />
                    </div>

                    {bin && bin.children.length > 0 && onSmartRelinkChildren && (
                        <div className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-[#1ed760]/10 border border-[#1ed760]/30">
                            <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#1ed760]">
                                    Relink thông minh {bin.children.length} Bin con
                                </div>
                                <div className="text-[11px] text-[#cbcbcb]">
                                    Chọn thư mục cha trên ổ đĩa để tự khớp &amp; đồng bộ đúng các Bin con hiện có (bỏ qua thư mục thừa).
                                </div>
                            </div>
                            <Button
                                size="sm"
                                radius="full"
                                isDisabled={busy}
                                startContent={<Sparkles className="size-3.5" />}
                                className="bg-[#1ed760] font-bold text-black shrink-0"
                                onPress={async () => {
                                    setBusy(true)
                                    try {
                                        await onSmartRelinkChildren(bin.id)
                                        onClose()
                                    } finally {
                                        setBusy(false)
                                    }
                                }}
                            >
                                Quét &amp; Relink...
                            </Button>
                        </div>
                    )}
                </ModalBody>

                <ModalFooter className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        {bin?.linkedPath && (
                            <>
                                <Button
                                    size="sm"
                                    variant="flat"
                                    color="danger"
                                    radius="lg"
                                    isDisabled={busy}
                                    startContent={<Unlink className="size-3.5" />}
                                    onPress={async () => {
                                        if (!bin) return
                                        setBusy(true)
                                        try {
                                            await onUnlink(bin.id)
                                            onClose()
                                        } finally {
                                            setBusy(false)
                                        }
                                    }}
                                >
                                    Hủy liên kết
                                </Button>
                                <Button
                                    size="sm"
                                    variant="flat"
                                    radius="lg"
                                    isDisabled={busy}
                                    startContent={<RefreshIcon className="size-3.5" />}
                                    onPress={async () => {
                                        if (!bin) return
                                        setBusy(true)
                                        try {
                                            await onSyncNow(bin.id)
                                        } finally {
                                            setBusy(false)
                                        }
                                    }}
                                >
                                    Đồng bộ ngay
                                </Button>
                            </>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <Button size="sm" variant="flat" radius="lg" onPress={onClose}>
                            Hủy
                        </Button>
                        <Button
                            size="sm"
                            radius="lg"
                            isLoading={busy}
                            className={toneButton('blue')}
                            onPress={() => void handleSave()}
                        >
                            Lưu thay đổi
                        </Button>
                    </div>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
