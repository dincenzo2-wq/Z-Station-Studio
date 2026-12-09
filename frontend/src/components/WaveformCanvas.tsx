import { useCallback, useEffect, useRef, useState } from 'react'

function formatTime(sec: number): string {
    const s = Math.max(0, Number.isFinite(sec) ? sec : 0)
    const m = Math.floor(s / 60)
    const rem = s % 60
    return `${String(m).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`
}

export function WaveformCanvas({
    peaks,
    duration,
    currentTime,
    inSec,
    outSec,
    onSeek,
    onSelectionChange,
}: {
    peaks: number[] | null
    duration: number
    currentTime: number
    inSec: number
    outSec: number
    onSeek: (sec: number) => void
    onSelectionChange: (inSec: number, outSec: number) => void
}) {
    const containerRef = useRef<HTMLDivElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const [size, setSize] = useState({ width: 0, height: 0 })
    const [hoverX, setHoverX] = useState<number | null>(null)
    const dragModeRef = useRef<'none' | 'seek' | 'select'>('none')
    const selectAnchorRef = useRef<number>(0)

    useEffect(() => {
        const el = containerRef.current
        if (!el) return
        const ro = new ResizeObserver((entries) => {
            const rect = entries[0]?.contentRect
            if (!rect) return
            setSize({
                width: Math.max(0, Math.floor(rect.width)),
                height: Math.max(0, Math.floor(rect.height)),
            })
        })
        ro.observe(el)
        return () => ro.disconnect()
    }, [])

    useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas || size.width <= 0 || size.height <= 0) return
        const dpr = window.devicePixelRatio || 1
        canvas.width = Math.floor(size.width * dpr)
        canvas.height = Math.floor(size.height * dpr)
        const ctx = canvas.getContext('2d')
        if (!ctx) return

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        const w = size.width
        const h = size.height
        const midY = h / 2

        // Background
        ctx.fillStyle = '#121212'
        ctx.fillRect(0, 0, w, h)

        // Subtle center baseline
        ctx.strokeStyle = 'rgba(255,255,255,0.08)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(0, midY)
        ctx.lineTo(w, midY)
        ctx.stroke()

        const safeDur = Math.max(0.001, duration)
        const progress = Math.min(1, Math.max(0, currentTime / safeDur))
        const playheadX = progress * w

        // Trim In/Out region highlight
        const hasSel = outSec > inSec && outSec <= safeDur + 0.05
        if (hasSel) {
            const x1 = (inSec / safeDur) * w
            const x2 = (outSec / safeDur) * w
            ctx.fillStyle = 'rgba(14, 165, 233, 0.22)'
            ctx.fillRect(x1, 0, Math.max(1, x2 - x1), h)
        }

        // Waveform bars
        if (peaks && peaks.length > 0) {
            const grad = ctx.createLinearGradient(0, 0, 0, h)
            grad.addColorStop(0, '#38BDF8')
            grad.addColorStop(1, '#2563EB')

            const step = 3.5
            const barW = 2
            const maxBars = Math.max(1, Math.floor(w / step))

            for (let i = 0; i < maxBars; i++) {
                const x = i * step + 0.5
                const peakIdx = Math.min(
                    peaks.length - 1,
                    Math.floor((i / maxBars) * peaks.length)
                )
                const amp = Math.min(1, Math.max(0.05, peaks[peakIdx] ?? 0.1))
                const barH = Math.max(2, amp * (h - 10))
                const top = midY - barH / 2
                ctx.fillStyle = x <= playheadX ? grad : '#303036'
                ctx.beginPath()
                ctx.roundRect(x, top, barW, barH, 1)
                ctx.fill()
            }
        } else {
            // Subtle progress bar if peaks not ready yet
            ctx.fillStyle = '#2563EB'
            ctx.fillRect(0, midY - 1, playheadX, 2)
        }

        // Trim markers
        if (hasSel) {
            const x1 = (inSec / safeDur) * w
            const x2 = (outSec / safeDur) * w
            ctx.strokeStyle = '#34D399'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(x1, 0)
            ctx.lineTo(x1, h)
            ctx.stroke()

            ctx.strokeStyle = '#38BDF8'
            ctx.beginPath()
            ctx.moveTo(x2, 0)
            ctx.lineTo(x2, h)
            ctx.stroke()
        }

        // Playhead line
        if (duration > 0) {
            ctx.strokeStyle = '#38BDF8'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(playheadX, 0)
            ctx.lineTo(playheadX, h)
            ctx.stroke()
        }

        // Hover guide + floating timestamp pill
        if (hoverX !== null && duration > 0) {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)'
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(hoverX, 0)
            ctx.lineTo(hoverX, h)
            ctx.stroke()

            const hoverSec = (hoverX / w) * safeDur
            const label = formatTime(hoverSec)
            ctx.font = '600 11px ui-monospace, SFMono-Regular, Consolas, monospace'
            const tw = ctx.measureText(label).width
            const pw = tw + 10
            const ph = 18
            const px = Math.min(w - pw - 4, Math.max(4, hoverX - pw / 2))
            const py = 4

            ctx.fillStyle = 'rgba(24, 24, 27, 0.92)'
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.roundRect(px, py, pw, ph, 5)
            ctx.fill()
            ctx.stroke()

            ctx.fillStyle = '#FAFAFA'
            ctx.textBaseline = 'middle'
            ctx.fillText(label, px + 5, py + ph / 2 + 0.5)
        }
    }, [peaks, duration, currentTime, inSec, outSec, hoverX, size])

    const secFromClientX = useCallback(
        (clientX: number) => {
            const rect = containerRef.current?.getBoundingClientRect()
            if (!rect || rect.width <= 0 || duration <= 0) return 0
            const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
            return ratio * duration
        },
        [duration]
    )

    return (
        <div
            ref={containerRef}
            className="relative w-full h-[68px] rounded-xl overflow-hidden border border-white/[0.08] bg-[#121212] cursor-pointer"
            title="Click/Kéo để tua • Giữ Shift + Kéo để cắt đoạn In/Out • Chuột phải để xóa vùng chọn"
            onPointerDown={(e) => {
                if (e.button === 2) return
                if (duration <= 0) return
                e.currentTarget.setPointerCapture(e.pointerId)
                const sec = secFromClientX(e.clientX)
                if (e.shiftKey) {
                    dragModeRef.current = 'select'
                    selectAnchorRef.current = sec
                    onSelectionChange(sec, sec)
                } else {
                    dragModeRef.current = 'seek'
                    onSeek(sec)
                }
            }}
            onPointerMove={(e) => {
                const rect = containerRef.current?.getBoundingClientRect()
                if (rect) {
                    setHoverX(Math.min(rect.width, Math.max(0, e.clientX - rect.left)))
                }
                if (dragModeRef.current === 'seek') {
                    onSeek(secFromClientX(e.clientX))
                } else if (dragModeRef.current === 'select') {
                    const sec = secFromClientX(e.clientX)
                    const a = selectAnchorRef.current
                    onSelectionChange(Math.min(a, sec), Math.max(a, sec))
                }
            }}
            onPointerUp={(e) => {
                if (dragModeRef.current !== 'none') {
                    dragModeRef.current = 'none'
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId)
                    }
                }
            }}
            onPointerLeave={() => {
                setHoverX(null)
            }}
            onContextMenu={(e) => {
                e.preventDefault()
                if (outSec > inSec) {
                    onSelectionChange(0, 0)
                }
            }}
        >
            <canvas ref={canvasRef} className="block w-full h-full" />
        </div>
    )
}
