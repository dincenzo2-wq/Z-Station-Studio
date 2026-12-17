import { cn } from '@heroui/react'
import type { ComponentType } from 'react'
import { ASSET_TILE, type AssetTone } from './assetTone'

const SIZES = {
    xs: 'size-5 rounded-[6px] [&>svg]:size-3',
    sm: 'size-[22px] rounded-md [&>svg]:size-[13px]',
    md: 'size-[26px] rounded-[7px] [&>svg]:size-[15px]',
    lg: 'size-8 rounded-lg [&>svg]:size-4',
    xl: 'size-12 rounded-xl [&>svg]:size-5',
} as const

export type AssetTileSize = keyof typeof SIZES

/**
 * The one place asset colour appears at full strength: a compact gradient tile
 * behind a white glyph, keyed to the asset's media type or folder hue.
 */
export function AssetTile({
    icon: Icon,
    tone,
    size = 'sm',
    className,
}: {
    icon: ComponentType<{ className?: string }>
    tone: AssetTone
    size?: AssetTileSize
    className?: string
}) {
    return (
        <span
            aria-hidden={true}
            className={cn('grid shrink-0 place-items-center', ASSET_TILE[tone], SIZES[size], className)}
        >
            <Icon />
        </span>
    )
}
