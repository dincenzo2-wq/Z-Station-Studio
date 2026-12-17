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
        <Panel className="w-[292px] shrink-0 h-full flex flex-col border-l border-white/[0.08] rounded-none bg-[#17191c]/95">
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-white/[0.08]">
                <div className="flex items-center gap-2.5 min-w-0">
                    <IconTile icon={ZTagIcon} size="sm" />
                    <div className="min-w-0">
                        <div className="text-sm font-semibold truncate text-ink">Tag nhanh</div>
                        <div className="text-[11.5px] text-ink-2 truncate">
                            {selectedItems.length === 0
                                ? 'Chọn 1 hoặc nhiều file'
                                : selectedItems.length === 1
                                  ? selectedItems[0].fileName
                                  : `Đang chọn ${selectedItems.length} file`}
                        </div>
                    </div>
                </div>
                <Button
                    isIconOnly
                    size="sm"
                    variant="light"
                    radius="sm"
                    aria-label="Đóng tag nhanh"
                    className="text-ink-3 hover:text-ink hover:bg-white/[0.06]"
                    onPress={onClose}
                >
                    <XIcon className="size-4" />
                </Button>
            </div>

            {/* Search / Quick Add Input */}
            <div className="px-3.5 pt-3 pb-2.5 flex items-center gap-1.5">
                <Input
                    size="sm"
                    variant="flat"
                    radius="sm"
                    value={search}
                    onValueChange={setSearch}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && search.trim() && selectedPaths.length > 0) {
                            void handleCreateAndAssign()
                        }
                    }}
                    placeholder="Tìm hoặc tạo tag mới..."
                    startContent={<SearchIcon className="size-3.5 text-ink-3" />}
                    classNames={{
                        inputWrapper:
                            'bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08] h-8',
                        input: 'text-xs text-ink placeholder:text-ink-3',
                    }}
                />
                {canCreateNew && (
                    <Button
                        isIconOnly
                        size="sm"
                        color="primary"
                        radius="sm"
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
                    <div className="flex flex-col items-center justify-center text-center py-12 px-3 gap-2">
                        <TagIcon className="size-7 text-ink-3" />
                        <div className="text-xs font-medium text-ink">
                            Chưa chọn media nào
                        </div>
                        <div className="text-xs leading-relaxed text-ink-2">
                            Chọn một hoặc nhiều file (Ctrl/Shift) để gắn hoặc gỡ tag hàng loạt.
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Active Tags on Selection */}
                        <div className="flex flex-col gap-2">
                            <SectionTitle title={`Tag đang gắn (${activeTags.length})`} />
                            {activeTags.length === 0 ? (
                                <div className="text-xs text-ink-2">
                                    Chưa có tag nào trên lựa chọn hiện tại.
                                </div>
                            ) : (
                                <div className="flex flex-wrap gap-1.5">
                                    {activeTags.map(([tag, count]) => (
                                        <Chip
                                            key={tag}
                                            size="sm"
                                            variant="flat"
                                            radius="sm"
                                            onClose={() => void toggleTag(tag, true)}
                                            classNames={{
                                                base: 'bg-[#1ed760]/12 border border-[#1ed760]/35 text-[#1ed760] h-6 rounded-md',
                                                content: 'text-xs font-medium px-1.5',
                                                closeButton: 'text-[#1ed760] hover:text-ink',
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
                            <SectionTitle title={`Kho tag (${filteredTags.length})`} />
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
                                                'px-2 py-1 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5',
                                                hasAll
                                                    ? 'bg-[#1ed760]/15 border-[#1ed760]/40 text-[#1ed760] font-semibold'
                                                    : hasSome
                                                      ? 'bg-[#1ed760]/[0.07] border-[#1ed760]/25 text-[#1ed760]'
                                                      : 'bg-white/[0.05] border-white/[0.10] text-ink-2 hover:bg-white/[0.08] hover:text-ink'
                                            )}
                                        >
                                            <span>{t.name}</span>
                                            <span
                                                className={cn(
                                                    'text-[11px] font-mono tabular-nums',
                                                    hasAll || hasSome ? 'text-[#1ed760]/80' : 'text-ink-3'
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
