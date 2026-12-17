import { Button, cn } from '@heroui/react'
import { AngleDownSmall as AngleDownSmallIcon, AngleUpSmall as AngleUpSmallIcon } from '@zappicon/react'
import { useMemo, useState } from 'react'
import type { TagSummary } from '../lib/types'

const fmt = (n: number) => n.toLocaleString('vi-VN')

const CHIP = 'h-7 min-w-0 px-2.5 text-xs font-medium rounded-md transition-colors'
const CHIP_ACTIVE =
    'bg-white/[0.08] text-ink ring-1 ring-inset ring-white/[0.12] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
const CHIP_IDLE = 'text-ink-2 hover:text-ink hover:bg-white/[0.04]'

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
        <div className="shrink-0 px-4 py-2 border-b border-white/[0.06]">
            <div className="flex items-start gap-2">
                <div
                    className={cn(
                        'flex-1 min-w-0 flex flex-wrap items-center gap-2',
                        !expanded && 'max-h-7 overflow-hidden'
                    )}
                >
                    <Button
                        size="sm"
                        variant="light"
                        onPress={onToggleAll}
                        className={cn(CHIP, isAllActive ? CHIP_ACTIVE : CHIP_IDLE)}
                    >
                        Tất cả
                    </Button>

                    <Button
                        size="sm"
                        variant="light"
                        onPress={onToggleUntagged}
                        className={cn(CHIP, untaggedOnly ? CHIP_ACTIVE : CHIP_IDLE)}
                    >
                        Chưa tag <span className="ml-1 font-mono text-[11px] tabular-nums opacity-70">{fmt(untaggedCount)}</span>
                    </Button>

                    {orderedTags.map((tag) => {
                        const active = selectedTags.includes(tag.name)
                        return (
                            <Button
                                key={tag.name}
                                size="sm"
                                variant="light"
                                onPress={() => onToggleTag(tag.name)}
                                className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
                            >
                                {tag.name}
                            </Button>
                        )
                    })}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    {allTags.length > 6 && (
                        <Button
                            size="sm"
                            variant="light"
                            className="h-7 min-w-0 px-2 text-xs font-medium rounded-md text-ink-3 hover:text-ink hover:bg-white/[0.04]"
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
                        variant="light"
                        className="h-7 min-w-0 px-2.5 text-xs font-medium rounded-md bg-white/[0.03] text-ink-2 hover:text-ink hover:bg-white/[0.06] ring-1 ring-inset ring-white/[0.07]"
                        onPress={onToggleLogic}
                    >
                        <span className="text-ink-3">Lọc</span>
                        <span className="ml-1.5 font-mono text-[11px] tabular-nums text-ink">
                            {tagLogicAnd ? 'VÀ' : 'HOẶC'}
                        </span>
                    </Button>
                </div>
            </div>
        </div>
    )
}
