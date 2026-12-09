import { Button, Chip, cn, Input } from '@heroui/react'
import { Plus as PlusIcon, Search as SearchIcon, Tag as TagIcon, X as XIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { MediaItem, TagSummary } from '../../lib/types'
import { IconTile } from '../look/IconTile'
import { Panel } from '../look/Panel'
import { SectionTitle } from '../look/SectionTitle'
import { TagSimple as ZTagIcon } from '@zappicon/react'

export function QuickTagDrawer({
    selectedItems,
    allTags,
    onAssignTag,
    onClose,
}: {
    selectedItems: MediaItem[]
    allTags: TagSummary[]
    onAssignTag: (filePaths: string[], tag: string, add: boolean) => Promise<void>
    onClose: () => void
}) {
    const [search, setSearch] = useState('')
    const [busyTag, setBusyTag] = useState<string | null>(null)

    const selectedPaths = useMemo(() => selectedItems.map((i) => i.filePath), [selectedItems])

    const activeTagCounts = useMemo(() => {
        const map = new Map<string, number>()
        for (const item of selectedItems) {
            for (const t of item.tags) {
                map.set(t, (map.get(t) ?? 0) + 1)
            }
        }
        return map
    }, [selectedItems])

    const activeTags = useMemo(
        () => Array.from(activeTagCounts.entries()).sort((a, b) => b[1] - a[1]),
        [activeTagCounts]
    )

    const filteredTags = useMemo(() => {
        const q = search.trim().toLowerCase()
        if (!q) return allTags
        return allTags.filter((t) => t.name.toLowerCase().includes(q))
    }, [allTags, search])

    const canCreateNew = useMemo(() => {
        const trimmed = search.trim()
        if (!trimmed || selectedPaths.length === 0) return false
        return !allTags.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())
    }, [allTags, search, selectedPaths.length])

    const toggleTag = async (tag: string, currentlyHasAll: boolean) => {
        if (selectedPaths.length === 0) return
        setBusyTag(tag)
        try {
            await onAssignTag(selectedPaths, tag, !currentlyHasAll)
        } finally {
            setBusyTag(null)
        }
    }

    const handleCreateAndAssign = async () => {
        const trimmed = search.trim()
        if (!trimmed || selectedPaths.length === 0) return
        setBusyTag(trimmed)
        try {
            await onAssignTag(selectedPaths, trimmed, true)
            setSearch('')
        } finally {
            setBusyTag(null)
        }
    }

    return (
        <Panel className="w-[292px] shrink-0 h-full flex flex-col border-l border-white/[0.08] rounded-none bg-[#171719]/95">
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5 min-w-0">
                    <IconTile icon={ZTagIcon} tone="green" size="sm" />
                    <div className="min-w-0">
                        <div className="text-small font-semibold truncate text-white">Tag Nhanh</div>
                        <div className="text-[11px] text-[#b3b3b3] truncate">
                            {selectedItems.length === 0
                                ? 'Chọn 1 hoặc nhiều file'
                                : selectedItems.length === 1
                                  ? selectedItems[0].fileName
                                  : `Đang chọn ${selectedItems.length} file`}
                        </div>
                    </div>
                </div>
                <Button isIconOnly size="sm" variant="light" radius="lg" onPress={onClose}>
                    <XIcon className="size-4 text-[#b3b3b3] hover:text-white" />
                </Button>
            </div>

            {/* Search / Quick Add Input */}
            <div className="px-3.5 pt-3 pb-2.5 flex items-center gap-1.5">
                <Input
                    size="sm"
                    variant="flat"
                    radius="full"
                    value={search}
                    onValueChange={setSearch}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && search.trim() && selectedPaths.length > 0) {
                            void handleCreateAndAssign()
                        }
                    }}
                    placeholder="Tìm hoặc tạo tag mới..."
                    startContent={<SearchIcon className="size-3.5 text-[#b3b3b3]" />}
                    classNames={{
                        inputWrapper:
                            'bg-[#252525] hover:bg-[#2c2c2c] border border-white/10 h-8',
                        input: 'text-xs text-white placeholder:text-[#8e8e8e]',
                    }}
                />
                {canCreateNew && (
                    <Button
                        isIconOnly
                        size="sm"
                        color="primary"
                        radius="full"
                        isLoading={busyTag === search.trim()}
                        onPress={() => void handleCreateAndAssign()}
                        title="Tạo & gắn tag mới"
                    >
                        <PlusIcon className="size-4" />
                    </Button>
                )}
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto show-scrollbar px-3.5 pb-4 flex flex-col gap-4">
                {selectedItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center text-center py-12 px-3 gap-2 text-[#b3b3b3]">
                        <TagIcon className="size-8 opacity-40" />
                        <div className="text-xs font-medium text-white">
                            Chưa chọn Media nào
                        </div>
                        <div className="text-[11px] leading-relaxed text-[#b3b3b3]">
                            Click 1 hoặc nhiều file (Ctrl/Shift) để gắn hoặc gỡ tag hàng loạt ngay lập tức.
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Active Tags on Selection */}
                        <div className="flex flex-col gap-2">
                            <SectionTitle title={`Tag đang gắn (${activeTags.length})`} />
                            {activeTags.length === 0 ? (
                                <div className="text-[11.5px] text-[#b3b3b3] italic">
                                    Chưa có tag nào trên lựa chọn hiện tại.
                                </div>
                            ) : (
                                <div className="flex flex-wrap gap-1.5">
                                    {activeTags.map(([tag, count]) => (
                                        <Chip
                                            key={tag}
                                            size="sm"
                                            variant="flat"
                                            onClose={() => void toggleTag(tag, true)}
                                            classNames={{
                                                base: 'bg-[#1ed760]/20 border border-[#1ed760]/50 text-[#1ed760] h-6 rounded-full',
                                                content: 'text-[11.5px] font-semibold px-1.5',
                                                closeButton: 'text-[#1ed760] hover:text-white',
                                            }}
                                        >
                                            {tag}
                                            {selectedItems.length > 1 && count < selectedItems.length
                                                ? ` (${count}/${selectedItems.length})`
                                                : ''}
                                        </Chip>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* All Available Tags */}
                        <div className="flex flex-col gap-2">
                            <SectionTitle title={`Kho Tag (${filteredTags.length})`} />
                            <div className="flex flex-wrap gap-1.5">
                                {filteredTags.map((t) => {
                                    const countOnSel = activeTagCounts.get(t.name) ?? 0
                                    const hasAll =
                                        selectedItems.length > 0 &&
                                        countOnSel === selectedItems.length
                                    const hasSome = countOnSel > 0 && !hasAll

                                    return (
                                        <button
                                            key={t.name}
                                            type="button"
                                            disabled={busyTag === t.name}
                                            onClick={() => void toggleTag(t.name, hasAll)}
                                            className={cn(
                                                'px-2.5 py-1 rounded-full text-[11.5px] font-medium border transition-all flex items-center gap-1.5',
                                                hasAll
                                                    ? 'bg-[#1ed760] border-[#1ed760] text-black font-bold shadow-sm'
                                                    : hasSome
                                                      ? 'bg-[#1ed760]/20 border-[#1ed760]/50 text-[#1ed760] font-semibold'
                                                      : 'bg-[#252525] border-white/[0.12] text-[#e5e5e5] hover:bg-[#303030] hover:border-white/25 hover:text-white'
                                            )}
                                        >
                                            <span>{t.name}</span>
                                            <span
                                                className={cn(
                                                    'text-[10px] tabular-nums',
                                                    hasAll ? 'text-black/75 font-bold' : 'text-[#b3b3b3]'
                                                )}
                                            >
                                                {t.count}
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </Panel>
    )
}
