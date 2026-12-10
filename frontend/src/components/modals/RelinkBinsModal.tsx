import { useMemo, useState } from 'react'
import {
    Button,
    Modal,
    ModalBody,
    ModalContent,
    ModalHeader,
} from '@heroui/react'
import { FolderOpen, Link2, Sparkles, Unlink } from 'lucide-react'
import { invoke } from '../../lib/bridge'
import type { BinNode } from '../../lib/types'
import { toastError, toastSuccess } from '../toast'

interface FlatBinEntry {
    bin: BinNode
    breadcrumb: string
    isBroken: boolean
}

function collectNeedsRelink(nodes: BinNode[], parentPath = ''): FlatBinEntry[] {
    const out: FlatBinEntry[] = []
    for (const node of nodes) {
        const crumb = parentPath ? `${parentPath} / ${node.name}` : node.name
        const isBroken = Boolean(node.linkedPath) && node.isLinkValid === false
        const isUnlinked = !node.linkedPath
        if (isBroken || isUnlinked) {
            out.push({ bin: node, breadcrumb: crumb, isBroken })
        }
        if (node.children?.length) {
            out.push(...collectNeedsRelink(node.children, crumb))
        }
    }
    return out.sort((a, b) => Number(b.isBroken) - Number(a.isBroken))
}

interface RelinkBinsModalProps {
    isOpen: boolean
    onClose: () => void
    bins: BinNode[]
    onRelinkSave: (id: string, name: string, linkedPath: string, autoSync: boolean) => Promise<void>
    onSyncNow: (id: string) => Promise<void>
    onUnlink: (id: string) => Promise<void>
    onSmartRelinkAll?: () => Promise<void>
}

export function RelinkBinsModal({
    isOpen,
    onClose,
    bins,
    onRelinkSave,
    onSyncNow,
    onUnlink,
    onSmartRelinkAll,
}: RelinkBinsModalProps) {
    const [busyId, setBusyId] = useState<string | null>(null)
    const [smartBusy, setSmartBusy] = useState(false)

    const items = useMemo(() => collectNeedsRelink(bins), [bins])

    const handleQuickRelink = async (bin: BinNode) => {
        setBusyId(bin.id)
        try {
            if (bin.children?.length) {
                const res = await invoke<{
                    cancelled?: boolean
                    matchedCount?: number
                    totalChildren?: number
                    addedFiles?: number
                }>('bin:smartRelinkChildren', { parentBinId: bin.id, syncAfter: true })
                if (res?.cancelled) return
                toastSuccess(
                    `Đã Relink ${res?.matchedCount ?? 0}/${res?.totalChildren ?? 0} thư mục con (+${res?.addedFiles ?? 0} file)`
                )
                return
            }

            const picked = await invoke<{ path: string | null }>('dialog:pickFolder', {
                title: `Chọn thư mục cho "${bin.name}"`,
            })
            if (!picked?.path) return
            await onRelinkSave(bin.id, bin.name, picked.path, true)
            await onSyncNow(bin.id)
            toastSuccess(`Đã Relink "${bin.name}"`)
        } catch (err) {
            toastError('Relink thất bại', String(err))
        } finally {
            setBusyId(null)
        }
    }

    const handleQuickUnlink = async (bin: BinNode) => {
        setBusyId(bin.id)
        try {
            await onUnlink(bin.id)
        } catch (err) {
            toastError('Hủy liên kết thất bại', String(err))
        } finally {
            setBusyId(null)
        }
    }

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            size="2xl"
            scrollBehavior="inside"
            backdrop="blur"
            classNames={{
                base: 'bg-[#181818] border border-white/[0.08] rounded-2xl text-white shadow-[0_16px_48px_rgba(0,0,0,0.75)]',
                header: 'border-b border-white/[0.06] px-6 py-4',
                body: 'px-6 py-5 gap-3',
                closeButton:
                    'text-[#b3b3b3] hover:text-white hover:bg-[#282828] rounded-full top-3.5 right-3.5',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center justify-between gap-3 pr-12">
                    <div className="flex items-center gap-3">
                        <div className="flex size-9 items-center justify-center rounded-full bg-[#1ed760] text-black">
                            <Link2 className="size-4 stroke-[2.4]" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[15px] font-bold text-white">
                                Relink Thư mục ({items.length})
                            </span>
                            <span className="text-[11px] font-normal text-[#b3b3b3]">
                                Chọn 1 thư mục gốc để tự quét &amp; khớp toàn bộ Bin như DaVinci Resolve
                            </span>
                        </div>
                    </div>

                    {onSmartRelinkAll && (
                        <Button
                            size="sm"
                            radius="full"
                            isLoading={smartBusy}
                            onPress={async () => {
                                setSmartBusy(true)
                                try {
                                    await onSmartRelinkAll()
                                } finally {
                                    setSmartBusy(false)
                                }
                            }}
                            startContent={!smartBusy && <Sparkles className="size-3.5" />}
                            className="bg-[#1ed760] font-bold text-black shrink-0"
                        >
                            Relink từ thư mục...
                        </Button>
                    )}
                </ModalHeader>

                <ModalBody>
                    {items.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 text-center gap-2 text-[#b3b3b3]">
                            <Link2 className="size-8 text-[#1ed760] opacity-80" />
                            <div className="text-sm font-semibold text-white">
                                Tất cả thư mục đều đã liên kết đầy đủ!
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {items.map(({ bin, breadcrumb, isBroken }) => {
                                const busy = busyId === bin.id
                                return (
                                    <div
                                        key={bin.id}
                                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#121212] px-4 py-2.5"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className={`inline-block size-2 rounded-full shrink-0 ${
                                                        isBroken ? 'bg-[#ffa42b]' : 'bg-[#7c7c7c]'
                                                    }`}
                                                />
                                                <span className="text-[13px] font-semibold text-white truncate">
                                                    {breadcrumb}
                                                </span>
                                                <span className="text-[11px] text-[#b3b3b3] shrink-0 tabular-nums">
                                                    ({bin.totalCount})
                                                </span>
                                            </div>
                                            <div
                                                className={`mt-0.5 pl-4 font-mono text-[11px] truncate ${
                                                    isBroken ? 'text-[#ffa42b]' : 'text-[#8e8e8e]'
                                                }`}
                                                title={bin.linkedPath || undefined}
                                            >
                                                {isBroken
                                                    ? `Mất link: ${bin.linkedPath}`
                                                    : 'Chưa liên kết thư mục ổ đĩa'}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <Button
                                                size="sm"
                                                radius="full"
                                                isLoading={busy}
                                                onPress={() => void handleQuickRelink(bin)}
                                                startContent={
                                                    !busy && <FolderOpen className="size-3.5" />
                                                }
                                                className="h-7 bg-[#1f1f1f] hover:bg-[#1ed760] hover:text-black text-white px-3 text-[11.5px] font-semibold transition-colors"
                                            >
                                                Relink...
                                            </Button>

                                            {isBroken && (
                                                <Button
                                                    isIconOnly
                                                    size="sm"
                                                    radius="full"
                                                    variant="flat"
                                                    isDisabled={busy}
                                                    onPress={() => void handleQuickUnlink(bin)}
                                                    title="Hủy liên kết"
                                                    className="h-7 w-7 bg-[#f3727f]/15 text-[#f3727f] hover:bg-[#f3727f]/25"
                                                >
                                                    <Unlink className="size-3.5" />
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </ModalBody>
            </ModalContent>
        </Modal>
    )
}
