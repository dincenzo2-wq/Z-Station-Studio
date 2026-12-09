import {
    Button,
    Input,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import { Folder as FolderIcon, FolderPlus as FolderPlusIcon } from '@zappicon/react'
import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { BinNode } from '../../lib/types'
import { IconTile } from '../look/IconTile'

interface FlatBin {
    id: string
    name: string
    depth: number
    totalCount: number
}

function flattenBins(nodes: BinNode[], depth = 0, out: FlatBin[] = []): FlatBin[] {
    for (const n of nodes) {
        out.push({ id: n.id, name: n.name, depth, totalCount: n.totalCount })
        if (n.children.length > 0) flattenBins(n.children, depth + 1, out)
    }
    return out
}

export function PickBinModal({
    isOpen,
    onClose,
    bins,
    selectedCount,
    onPickBin,
}: {
    isOpen: boolean
    onClose: () => void
    bins: BinNode[]
    selectedCount: number
    onPickBin: (binId: string, binName: string) => Promise<void>
}) {
    const [search, setSearch] = useState('')
    const [busyId, setBusyId] = useState<string | null>(null)

    const flat = useMemo(() => flattenBins(bins), [bins])
    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase()
        if (!q) return flat
        return flat.filter((b) => b.name.toLowerCase().includes(q))
    }, [flat, search])

    return (
        <Modal
            isOpen={isOpen}
            onOpenChange={(open) => !open && onClose()}
            size="md"
            backdrop="blur"
            classNames={{
                base: 'bg-[#1b1b1d] border border-white/[0.08] rounded-2xl text-foreground',
                header: 'border-b border-white/[0.08] py-4',
                footer: 'border-t border-white/[0.08] py-3',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center gap-3">
                    <IconTile icon={FolderPlusIcon} tone="green" size="md" />
                    <div>
                        <div className="text-base font-semibold">Cho vào Bin</div>
                        <div className="text-xs font-normal text-[#b3b3b3]">
                            Chọn Bin đích để thêm {selectedCount} file đang chọn
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-3">
                    <Input
                        size="sm"
                        variant="flat"
                        radius="full"
                        value={search}
                        onValueChange={setSearch}
                        placeholder="Tìm tên Bin..."
                        startContent={<Search className="size-3.5 text-[#b3b3b3]" />}
                        classNames={{
                            inputWrapper: 'bg-[#252525] border border-white/[0.08]',
                        }}
                    />

                    <div className="max-h-[320px] overflow-y-auto show-scrollbar flex flex-col gap-1 pr-1">
                        {filtered.length === 0 ? (
                            <div className="py-10 text-center text-xs text-[#b3b3b3]">
                                Chưa có Bin nào phù hợp.
                            </div>
                        ) : (
                            filtered.map((b) => (
                                <button
                                    key={b.id}
                                    type="button"
                                    disabled={busyId !== null}
                                    onClick={async () => {
                                        setBusyId(b.id)
                                        try {
                                            await onPickBin(b.id, b.name)
                                            onClose()
                                        } finally {
                                            setBusyId(null)
                                        }
                                    }}
                                    style={{ paddingLeft: `${12 + b.depth * 18}px` }}
                                    className="w-full flex items-center justify-between gap-2 pr-3 py-2 rounded-xl bg-white/[0.03] hover:bg-[#1ed760]/15 border border-transparent hover:border-[#1ed760]/35 text-left transition-colors"
                                >
                                    <span className="flex items-center gap-2 min-w-0">
                                        <FolderIcon className="size-4 text-[#1ed760] shrink-0" />
                                        <span className="text-[13px] font-medium truncate">
                                            {b.name}
                                        </span>
                                    </span>
                                    <span className="text-[11px] text-default-500 tabular-nums shrink-0">
                                        {b.totalCount}
                                    </span>
                                </button>
                            ))
                        )}
                    </div>
                </ModalBody>

                <ModalFooter>
                    <Button size="sm" variant="flat" radius="lg" onPress={onClose}>
                        Hủy
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
