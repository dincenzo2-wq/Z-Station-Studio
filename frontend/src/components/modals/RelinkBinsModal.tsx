import { useMemo, useState } from 'react'
import {
    Button,
    Chip,
    Modal,
    ModalBody,
    ModalContent,
    ModalHeader,
    Tab,
    Tabs,
} from '@heroui/react'
import { AlertTriangle, FolderOpen, Link2, Settings2, Sparkles, Unlink } from 'lucide-react'
import { invoke } from '../../lib/bridge'
import type { BinNode } from '../../lib/types'
import { toastError, toastSuccess } from '../toast'

interface FlatBinEntry {
    bin: BinNode
    breadcrumb: string
}

function flattenBins(nodes: BinNode[], parentPath = ''): FlatBinEntry[] {
    const out: FlatBinEntry[] = []
    for (const node of nodes) {
        const crumb = parentPath ? `${parentPath} / ${node.name}` : node.name
        out.push({ bin: node, breadcrumb: crumb })
        if (node.children?.length) {
            out.push(...flattenBins(node.children, crumb))
        }
    }
    return out
}

interface RelinkBinsModalProps {
    isOpen: boolean
    onClose: () => void
    bins: BinNode[]
    onRelinkSave: (id: string, name: string, linkedPath: string, autoSync: boolean) => Promise<void>
    onSyncNow: (id: string) => Promise<void>
    onUnlink: (id: string) => Promise<void>
    onOpenBinLink: (bin: BinNode) => void
    onSmartRelinkAll?: () => Promise<void>
}

export function RelinkBinsModal({
    isOpen,
    onClose,
    bins,
    onRelinkSave,
    onSyncNow,
    onUnlink,
    onOpenBinLink,
    onSmartRelinkAll,
}: RelinkBinsModalProps) {
    const [tab, setTab] = useState<'broken' | 'unlinked'>('broken')
    const [busyId, setBusyId] = useState<string | null>(null)
    const [smartBusy, setSmartBusy] = useState(false)

    const { brokenBins, unlinkedBins } = useMemo(() => {
        const all = flattenBins(bins)
        return {
            brokenBins: all.filter((e) => Boolean(e.bin.linkedPath) && e.bin.isLinkValid === false),
            unlinkedBins: all.filter((e) => !e.bin.linkedPath),
        }
    }, [bins])

    const handleQuickRelink = async (bin: BinNode) => {
        setBusyId(bin.id)
        try {
            const picked = await invoke<{ path: string | null }>('dialog:pickFolder', {
                title: `Chọn thư mục mới cho "${bin.name}"`,
            })
            if (!picked?.path) return
            await onRelinkSave(bin.id, bin.name, picked.path, true)
            await onSyncNow(bin.id)
            toastSuccess(`Đã Relink "${bin.name}" thành công`)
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

    const activeList = tab === 'broken' ? brokenBins : unlinkedBins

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
                body: 'px-6 py-5 gap-4',
                closeButton:
                    'text-[#b3b3b3] hover:text-white hover:bg-[#282828] rounded-full top-3.5 right-3.5',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center justify-between gap-3 pr-12">
                    <div className="flex items-center gap-3">
                        <div className="flex size-9 items-center justify-center rounded-full bg-[#ffa42b]/20 text-[#ffa42b]">
                            <AlertTriangle className="size-4" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[15px] font-bold text-white">
                                Kiểm tra &amp; Relink Thư mục
                            </span>
                            <span className="text-[11px] font-normal text-[#b3b3b3]">
                                Phát hiện thư mục mất kết nối hoặc chưa liên kết ổ đĩa
                            </span>
                        </div>
                    </div>

                    <Tabs
                        size="sm"
                        radius="full"
                        selectedKey={tab}
                        onSelectionChange={(k) => setTab(k as 'broken' | 'unlinked')}
                        classNames={{
                            tabList: 'bg-[#121212] p-1 border border-white/[0.06]',
                            cursor: 'bg-[#1ed760]',
                            tab: 'h-7 px-3 text-[12px] font-semibold',
                            tabContent:
                                'text-[#b3b3b3] group-data-[selected=true]:text-black group-data-[selected=true]:font-bold',
                        }}
                    >
                        <Tab
                            key="broken"
                            title={
                                <span className="flex items-center gap-1.5">
                                    Lỗi link
                                    <Chip
                                        size="sm"
                                        className="h-4 min-w-4 px-1 text-[10px] bg-[#ffa42b]/25 text-[#ffa42b] font-bold"
                                    >
                                        {brokenBins.length}
                                    </Chip>
                                </span>
                            }
                        />
                        <Tab
                            key="unlinked"
                            title={
                                <span className="flex items-center gap-1.5">
                                    Chưa link
                                    <Chip
                                        size="sm"
                                        className="h-4 min-w-4 px-1 text-[10px] bg-white/10 text-[#e5e5e5] font-bold"
                                    >
                                        {unlinkedBins.length}
                                    </Chip>
                                </span>
                            }
                        />
                    </Tabs>
                </ModalHeader>

                <ModalBody>
                    {onSmartRelinkAll && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1ed760]/30 bg-[#1ed760]/10 px-4 py-3">
                            <div className="min-w-0 flex-1">
                                <div className="text-[12.5px] font-bold text-[#1ed760]">
                                    Relink thông minh theo thư mục cha
                                </div>
                                <div className="text-[11px] text-[#cbcbcb]">
                                    Chọn 1 thư mục cha trên ổ đĩa — app sẽ tự quét và khớp đúng các Bin đang có (không import thư mục thừa).
                                </div>
                            </div>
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
                                Quét thư mục cha...
                            </Button>
                        </div>
                    )}

                    {activeList.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 text-center gap-2 text-[#b3b3b3]">
                            <Link2 className="size-8 text-[#1ed760] opacity-80" />
                            <div className="text-sm font-semibold text-white">
                                {tab === 'broken'
                                    ? 'Tất cả liên kết thư mục đều hoạt động bình thường!'
                                    : 'Tất cả Bin đều đã được liên kết với ổ đĩa.'}
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {activeList.map(({ bin, breadcrumb }) => {
                                const isBroken = Boolean(bin.linkedPath) && bin.isLinkValid === false
                                const busy = busyId === bin.id
                                return (
                                    <div
                                        key={bin.id}
                                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#121212] px-4 py-3"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                                <span className="text-[13px] font-semibold text-white truncate">
                                                    {breadcrumb}
                                                </span>
                                                <span className="text-[11px] text-[#b3b3b3] shrink-0 tabular-nums">
                                                    ({bin.totalCount} media)
                                                </span>
                                            </div>
                                            <div
                                                className={`mt-0.5 font-mono text-[11px] truncate ${
                                                    isBroken ? 'text-[#ffa42b]' : 'text-[#8e8e8e]'
                                                }`}
                                                title={bin.linkedPath || undefined}
                                            >
                                                {isBroken
                                                    ? `⚠ Không tìm thấy: ${bin.linkedPath}`
                                                    : 'Chưa gắn đường dẫn thư mục ổ đĩa'}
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
                                                className="h-7 bg-[#1ed760] px-3 text-[11.5px] font-bold text-black"
                                            >
                                                {isBroken ? 'Relink...' : 'Liên kết...'}
                                            </Button>

                                            <Button
                                                isIconOnly
                                                size="sm"
                                                radius="full"
                                                variant="flat"
                                                isDisabled={busy}
                                                onPress={() => {
                                                    onClose()
                                                    onOpenBinLink(bin)
                                                }}
                                                title="Mở cài đặt chi tiết"
                                                className="h-7 w-7 bg-[#1f1f1f] text-[#cbcbcb] hover:text-white"
                                            >
                                                <Settings2 className="size-3.5" />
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
