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
import { AssetTile } from '../look/AssetTile'
import { assetToneOfBin } from '../look/assetTone'
import { IconTile } from '../look/IconTile'
import { MODAL_BASE, MODAL_SUBTITLE, MODAL_TITLE } from '../look/modal'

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
            classNames={MODAL_BASE}
        >
            <ModalContent>
                <ModalHeader className="flex items-center gap-3">
                    <IconTile icon={FolderPlusIcon} size="md" />
                    <div>
                        <div className={MODAL_TITLE}>Cho vào Bin</div>
                        <div className={MODAL_SUBTITLE}>
                            Chọn Bin đích để thêm {selectedCount} file đang chọn
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-3">
                    <Input
                        size="sm"
                        variant="flat"
                        radius="sm"
                        value={search}
                        onValueChange={setSearch}
                        placeholder="Tìm tên Bin..."
                        startContent={<Search className="size-3.5 text-ink-3" />}
                        classNames={{
                            inputWrapper: 'bg-white/[0.05] border border-white/[0.08]',
                            input: 'text-[13px] text-ink placeholder:text-ink-3',
                        }}
                    />

                    <div className="max-h-[320px] overflow-y-auto show-scrollbar flex flex-col gap-1 pr-1">
                        {filtered.length === 0 ? (
                            <div className="py-10 text-center text-xs text-ink-2">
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
                                    style={{ paddingLeft: `${10 + b.depth * 18}px` }}
                                    className="w-full flex items-center justify-between gap-2 pr-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.05] hover:border-white/[0.10] text-left transition-colors"
                                >
                                    <span className="flex items-center gap-2.5 min-w-0">
                                        <AssetTile
                                            icon={FolderIcon}
                                            tone={assetToneOfBin({ id: b.id, name: b.name })}
                                            size="xs"
                                        />
                                        <span className="text-[13px] font-medium text-ink truncate">
                                            {b.name}
                                        </span>
                                    </span>
                                    <span className="text-[11px] font-mono text-ink-3 tabular-nums shrink-0">
                                        {b.totalCount}
                                    </span>
                                </button>
                            ))
                        )}
                    </div>
                </ModalBody>

                <ModalFooter>
                    <Button size="sm" variant="flat" radius="sm" onPress={onClose}>
                        Hủy
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
