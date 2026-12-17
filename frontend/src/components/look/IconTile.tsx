import { cn } from '@heroui/react'
import type { ComponentType } from 'react'
import type { Tone } from './tones'

const SIZES = {
    xs: 'size-7 rounded-md [&>svg]:size-4',
    sm: 'size-8 rounded-md [&>svg]:size-4',
    md: 'size-9 rounded-lg [&>svg]:size-[18px]',
    lg: 'size-10 rounded-[10px] [&>svg]:size-[18px]',
    xl: 'size-12 rounded-xl [&>svg]:size-5',
    '2xl': 'size-16 rounded-2xl [&>svg]:size-7',
} as const

export type TileSize = keyof typeof SIZES

/**
 * A quiet neutral tile. Tone is kept in the API for the callers that still pass it,
 * but the chrome no longer carries per-section hue: color lives in the content.
 */
export function IconTile({
    icon: Icon,
    size = 'md',
    className,
}: {
    icon: ComponentType<{ className?: string }>
    tone?: Tone
    size?: TileSize
    className?: string
}) {
    return (
        <span
            aria-hidden={true}
            className={cn(
                'grid shrink-0 place-items-center bg-white/[0.05] text-ink-2 ring-1 ring-inset ring-white/[0.06]',
                SIZES[size],
                className
            )}
        >
            <Icon />
        </span>
    )
}
