import { cn } from '@heroui/react'
import type { ReactNode } from 'react'

export const SURFACE = [
    'rounded-2xl bg-surface',
    'ring-1 ring-inset ring-white/[0.07]',
].join(' ')

export const SURFACE_HOVER = 'hover:bg-[#1c1f23] hover:ring-white/[0.11]'

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn('relative', SURFACE, className)}>{children}</div>
}
