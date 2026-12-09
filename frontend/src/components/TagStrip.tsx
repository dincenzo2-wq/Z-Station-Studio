import { Button, cn } from '@heroui/react'
import { AngleDownSmall as AngleDownSmallIcon, AngleUpSmall as AngleUpSmallIcon, TagSimple as TagSimpleIcon } from '@zappicon/react'
import { useMemo, useState } from 'react'
import type { TagSummary } from '../lib/types'

export function TagStrip({
    allTags,
    selectedTags,
    untaggedOnly,
    untaggedCount,
    tagLogicAnd,
    onToggleAll,
    onToggleUntagged,
    onToggleTag,
    onToggleLogic,
}: {
    allTags: TagSummary[]
    selectedTags: string[]
    untaggedOnly: boolean
    untaggedCount: number
    tagLogicAnd: boolean
    onToggleAll: () => void
    onToggleUntagged: () => void
    onToggleTag: (tag: string) => void
    onToggleLogic: () => void
}) {
    const [expanded, setExpanded] = useState(false)

    const orderedTags = useMemo(() => {
        const activeSet = new Set(selectedTags)
        const active = allTags.filter((t) => activeSet.has(t.name))
        const rest = allTags.filter((t) => !activeSet.has(t.name))
        return [...active, ...rest]
    }, [allTags, selectedTags])

    const isAllActive = selectedTags.length === 0 && !untaggedOnly

    return (
        <div className="shrink-0 px-7 pb-3">
            <div className="flex items-start gap-2">
                <div
                    className={cn(
                        'flex-1 min-w-0 flex flex-wrap items-center gap-1.5',
                        !expanded && 'max-h-8 overflow-hidden'
                    )}
                >
                    <Button
                        size="sm"
                        variant="flat"
                        onPress={onToggleAll}
                        className={cn(
                            'h-7 min-w-0 px-3 text-xs font-semibold rounded-full transition-colors',
                            isAllActive
                                ? 'bg-[#1ed760] text-black font-bold'
                                : 'bg-[#242424] text-[#e5e5e5] border border-white/[0.08] hover:text-white hover:bg-[#2e2e2e]'
                        )}
                    >
                        Tất cả
                    </Button>

                    <Button
                        size="sm"
                        variant="flat"
                        onPress={onToggleUntagged}
                        className={cn(
                            'h-7 min-w-0 px-3 text-xs font-semibold rounded-full transition-colors',
                            untaggedOnly
                                ? 'bg-[#1ed760] text-black font-bold'
                                : 'bg-[#242424] text-[#e5e5e5] border border-white/[0.08] hover:text-white hover:bg-[#2e2e2e]'
                        )}
                    >
                        Chưa tag ({untaggedCount})
                    </Button>

                    {orderedTags.map((tag) => {
                        const active = selectedTags.includes(tag.name)
                        return (
                            <Button
                                key={tag.name}
                                size="sm"
                                variant="flat"
                                startContent={<TagSimpleIcon className="size-3 shrink-0" />}
                                onPress={() => onToggleTag(tag.name)}
                                className={cn(
                                    'h-7 min-w-0 px-3 text-xs font-medium rounded-full transition-colors',
                                    active
                                        ? 'bg-[#1ed760] text-black font-bold'
                                        : 'bg-[#242424] text-[#e5e5e5] border border-white/[0.08] hover:text-white hover:bg-[#2e2e2e]'
                                )}
                            >
                                {tag.name}
                            </Button>
                        )
                    })}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {allTags.length > 6 && (
                        <Button
                            size="sm"
                            variant="flat"
                            className="h-7 min-w-0 px-3 text-xs rounded-full bg-[#242424] text-[#e5e5e5] border border-white/[0.08] hover:text-white hover:bg-[#2e2e2e]"
                            endContent={
                                expanded ? (
                                    <AngleUpSmallIcon className="size-3.5" />
                                ) : (
                                    <AngleDownSmallIcon className="size-3.5" />
                                )
                            }
                            onPress={() => setExpanded((v) => !v)}
                        >
                            {expanded ? 'Thu gọn' : 'Xem thêm'}
                        </Button>
                    )}

                    <Button
                        size="sm"
                        variant="flat"
                        color={tagLogicAnd ? 'default' : 'primary'}
                        className={cn(
                            'h-7 min-w-0 px-3 text-xs font-semibold rounded-full',
                            tagLogicAnd
                                ? 'bg-[#242424] text-[#e5e5e5] border border-white/[0.08] hover:text-white hover:bg-[#2e2e2e]'
                                : 'font-bold'
                        )}
                        onPress={onToggleLogic}
                    >
                        {tagLogicAnd ? 'Lọc: VÀ' : 'Lọc: HOẶC'}
                    </Button>
                </div>
            </div>
        </div>
    )
}
