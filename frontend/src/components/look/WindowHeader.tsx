import { cn } from '@heroui/react'
import type { ComponentType, ReactNode } from 'react'
import { IconTile } from './IconTile'
import type { Tone } from './tones'

export interface WindowLook {
    title: string
    icon: ComponentType<{ className?: string }>
    tone: Tone
}

export function WindowHeader({
    look,
    title,
    description,
    actions,
    className,
}: {
    look: WindowLook
    title?: ReactNode
    description?: ReactNode
    actions?: ReactNode
    className?: string
}) {
    return (
        <header className={cn('flex items-center gap-3', className)}>
            <IconTile icon={look.icon} tone={look.tone} size="lg" />
            <div className="flex flex-col flex-1 min-w-0 gap-0.5">
                <h1 className="text-xl font-medium leading-tight tracking-tight text-ink text-balance">
                    {title ?? look.title}
                </h1>
                {description && (
                    <p className="leading-snug text-small text-ink-2 text-pretty">{description}</p>
                )}
            </div>
            {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </header>
    )
}
