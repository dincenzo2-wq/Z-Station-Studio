import { cn } from '@heroui/react'
import { type ReactNode, useEffect, useRef } from 'react'

export interface ContextMenuItem {
    id: string
    label: string
    icon?: ReactNode
    shortcut?: string
    danger?: boolean
    disabled?: boolean
    dividerBefore?: boolean
    onClick: () => void
}

export function ContextMenu({
    x,
    y,
    items,
    onClose,
}: {
    x: number
    y: number
    items: ContextMenuItem[]
    onClose: () => void
}) {
    const ref = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const onDown = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                onClose()
            }
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        window.addEventListener('mousedown', onDown)
        window.addEventListener('keydown', onKey)
        window.addEventListener('scroll', onClose, true)
        return () => {
            window.removeEventListener('mousedown', onDown)
            window.removeEventListener('keydown', onKey)
            window.removeEventListener('scroll', onClose, true)
        }
    }, [onClose])

    // Clamp menu inside viewport
    const estWidth = 228
    const estHeight = items.length * 34 + 16
    const left = Math.max(8, Math.min(x, window.innerWidth - estWidth - 8))
    const top = Math.max(8, Math.min(y, window.innerHeight - estHeight - 8))

    return (
        <div
            ref={ref}
            style={{ left, top }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[100] min-w-[220px] py-1.5 px-1.5 rounded-xl bg-[#1b1b1d]/95 backdrop-blur-md border border-white/[0.10] shadow-2xl shadow-black/70 select-none"
        >
            {items.map((item) => (
                <div key={item.id}>
                    {item.dividerBefore && <div className="my-1 border-t border-white/[0.08]" />}
                    <button
                        type="button"
                        disabled={item.disabled}
                        onClick={() => {
                            if (item.disabled) return
                            onClose()
                            item.onClick()
                        }}
                        className={cn(
                            'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors text-left',
                            item.disabled
                                ? 'opacity-40 cursor-not-allowed'
                                : item.danger
                                  ? 'text-rose-400 hover:bg-rose-500/15'
                                  : 'text-foreground/90 hover:bg-white/[0.08] hover:text-white'
                        )}
                    >
                        <span className="flex items-center gap-2.5 min-w-0">
                            {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
                            <span className="truncate">{item.label}</span>
                        </span>
                        {item.shortcut && (
                            <span className="text-[11px] text-default-400 shrink-0 font-mono">
                                {item.shortcut}
                            </span>
                        )}
                    </button>
                </div>
            ))}
        </div>
    )
}
