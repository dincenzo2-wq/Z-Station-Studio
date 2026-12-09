import { cn } from '@heroui/react'
import type { ReactNode } from 'react'

export const SURFACE = [
    'rounded-2xl bg-[#181818]',
    'shadow-[0_0_0_1px_rgb(255_255_255/0.06),0_8px_24px_rgb(0_0_0/0.45)]',
].join(' ')

export const SURFACE_HOVER = [
    'hover:bg-[#252525]',
    'hover:shadow-[0_0_0_1px_rgb(255_255_255/0.12),0_8px_16px_rgb(0_0_0/0.55)]',
].join(' ')

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn('relative', SURFACE, className)}>{children}</div>
}
