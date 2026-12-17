import { useEffect, useMemo, useRef, useState } from 'react'
import {
    Button,
    Chip,
    Input,
    Modal,
    ModalBody,
    ModalContent,
    ModalHeader,
    Progress,
    Select,
    SelectItem,
    Switch,
} from '@heroui/react'
import {
    AlertTriangle,
    Check,
    CheckCircle2,
    Copy,
    Download,
    FolderOpen,
    Music,
    Play,
    Settings2,
    Sparkles,
    Square,
    Terminal,
    Trash2,
    Wrench,
    Youtube,
} from 'lucide-react'
import { invoke, onBridgeEvent } from '../../lib/bridge'
import type { DownloaderState } from '../../lib/types'
import { IconTile } from '../look/IconTile'
import { MODAL_BASE, MODAL_CARD, MODAL_SUBTITLE, MODAL_TITLE } from '../look/modal'
import { toastError, toastSuccess } from '../toast'

interface DownloaderModalProps {
    isOpen: boolean
    onClose: () => void
    activeBinId: string | null
    activeBinName: string | null
    onImported?: () => void
}

type SourceOption = 'auto' | 'spotify' | 'youtube' | 'artlist' | 'musicbed'
type LogLevel = 'info' | 'success' | 'warn' | 'error'

interface LogEntry {
    id: number
    time: string
    message: string
    level: LogLevel
}

const SOURCE_OPTIONS: Array<{ key: SourceOption; label: string }> = [
    { key: 'auto', label: 'Tự động' },
    { key: 'spotify', label: 'Spotify' },
    { key: 'youtube', label: 'YouTube' },
    { key: 'artlist', label: 'Artlist' },
    { key: 'musicbed', label: 'Musicbed' },
]

function detectSourceHint(url: string): SourceOption {
    const u = url.toLowerCase()
    if (u.includes('spotify.com') || u.includes('spotify:')) return 'spotify'
    if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube'
    if (
        u.includes('artlist.io') ||
        u.includes('/content/music/') ||
        u.includes('y29udgvudc9') ||
        u.endsWith('.aac') ||
        u.includes('.aac?')
    )
        return 'artlist'
    if (u.includes('musicbed.com')) return 'musicbed'
    return 'auto'
}

export function DownloaderModal({
    isOpen,
    onClose,
    activeBinId,
    activeBinName,
    onImported,
}: DownloaderModalProps) {
    const [tab, setTab] = useState<'download' | 'settings'>('download')
    const [state, setState] = useState<DownloaderState | null>(null)
    const [url, setUrl] = useState('')
    const [source, setSource] = useState<SourceOption>('auto')
    const [ytMode, setYtMode] = useState<'mp3' | 'mp4'>('mp3')
    const [ytQuality, setYtQuality] = useState<'best' | '4k' | '1080p' | '720p' | '480p'>('1080p')
    const [artlistFormat, setArtlistFormat] = useState<'aac' | 'mp3'>('aac')
    const [isDownloading, setIsDownloading] = useState(false)
    const [isInstallingTools, setIsInstallingTools] = useState(false)
    const [artlistLoggingIn, setArtlistLoggingIn] = useState(false)
    const [toolsProgress, setToolsProgress] = useState<{ percent: number; message: string } | null>(
        null
    )
    const [logs, setLogs] = useState<LogEntry[]>([])
    const [copiedToken, setCopiedToken] = useState(false)
    const [savingSettings, setSavingSettings] = useState(false)
    const [savedFeedback, setSavedFeedback] = useState(false)

    // Local editable settings draft
    const [draftSaveDir, setDraftSaveDir] = useState('')
    const [draftSpotdlPath, setDraftSpotdlPath] = useState('')
    const [draftYtDlpPath, setDraftYtDlpPath] = useState('')
    const [draftAutoImport, setDraftAutoImport] = useState(true)
    const [draftFormat, setDraftFormat] = useState('mp3')
    const [draftBitrate, setDraftBitrate] = useState('320k')
    const [draftOverwrite, setDraftOverwrite] = useState('skip')
    const [draftLyrics, setDraftLyrics] = useState(true)
    const [draftArtlistToken, setDraftArtlistToken] = useState('')
    const [draftMusicbedToken, setDraftMusicbedToken] = useState('')

    const logIdRef = useRef(0)
    const logEndRef = useRef<HTMLDivElement | null>(null)

    const appendLog = (message: string, level: LogLevel = 'info') => {
        const now = new Date()
        const time = now.toLocaleTimeString('vi-VN', { hour12: false })
        setLogs((prev) => [
            ...prev.slice(-240),
            { id: ++logIdRef.current, time, message, level },
        ])
    }

    const syncDraftFromState = (s: DownloaderState) => {
        setState(s)
        setIsDownloading(s.isDownloading)
        setDraftSaveDir(s.saveDirectory)
        setDraftSpotdlPath(s.spotdlPath)
        setDraftYtDlpPath(s.ytDlpPath)
        setDraftAutoImport(s.autoImportToBin)
        setDraftFormat(s.settings.format || 'mp3')
        setDraftBitrate(s.settings.bitrate || '320k')
        setDraftOverwrite(s.settings.overwrite || 'skip')
        setDraftLyrics(Boolean(s.settings.lyrics))
        setArtlistFormat(s.settings.artlistFormat === 'mp3' ? 'mp3' : 'aac')
        setDraftArtlistToken(s.settings.artlistToken || '')
        setDraftMusicbedToken(s.settings.musicbedToken || '')
    }

    useEffect(() => {
        if (!isOpen) return
        invoke<DownloaderState>('downloader:getState')
            .then(syncDraftFromState)
            .catch(() => {})
    }, [isOpen])

    useEffect(() => {
        const unsubLog = onBridgeEvent<{ message: string; level?: LogLevel }>(
            'downloader:log',
            (payload) => {
                if (payload?.message) {
                    appendLog(payload.message, payload.level || 'info')
                }
            }
        )
        const unsubProg = onBridgeEvent<{ percent: number; message: string }>(
            'downloader:toolsProgress',
            (payload) => {
                if (payload) {
                    setToolsProgress({
                        percent: Math.max(0, Math.min(100, payload.percent ?? 0)),
                        message: payload.message || '',
                    })
                }
            }
        )
        const unsubDone = onBridgeEvent<{ success: boolean; importedCount?: number }>(
            'downloader:done',
            (payload) => {
                setIsDownloading(false)
                if (payload?.success && onImported) {
                    onImported()
                }
                invoke<DownloaderState>('downloader:getState')
                    .then(syncDraftFromState)
                    .catch(() => {})
            }
        )
        return () => {
            unsubLog()
            unsubProg()
            unsubDone()
        }
    }, [onImported])

    useEffect(() => {
        logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [logs])

    const effectiveSource = useMemo<SourceOption>(() => {
        if (source !== 'auto') return source
        return detectSourceHint(url)
    }, [source, url])

    const missingTools = useMemo(() => {
        if (!state) return []
        const missing: string[] = []
        if (!state.toolStatus.ytDlpOk) missing.push('yt-dlp.exe')
        if (!state.toolStatus.spotdlOk) missing.push('spotdl.exe')
        if (!state.toolStatus.ffmpegOk) missing.push('ffmpeg.exe')
        return missing
    }, [state])

    const handleInstallTools = async () => {
        if (isInstallingTools) return
        setIsInstallingTools(true)
        setToolsProgress({ percent: 5, message: 'Đang khởi tạo tải công cụ...' })
        appendLog('Bắt đầu cài đặt tự động yt-dlp, spotdl & ffmpeg...', 'info')
        try {
            const res = await invoke<{
                success: boolean
                message: string
                state: DownloaderState
            }>('downloader:installTools')
            if (res?.state) syncDraftFromState(res.state)
            appendLog(res?.message || 'Hoàn tất.', res?.success ? 'success' : 'error')
        } catch (err) {
            appendLog(`Lỗi cài công cụ: ${String(err)}`, 'error')
        } finally {
            setIsInstallingTools(false)
        }
    }

    const handleStartDownload = async () => {
        const trimmed = url.trim()
        if (!trimmed) {
            appendLog('Vui lòng dán liên kết Spotify, YouTube, Artlist hoặc Musicbed.', 'warn')
            return
        }
        setIsDownloading(true)
        try {
            const res = await invoke<{ success: boolean; message?: string }>('downloader:start', {
                url: trimmed,
                source,
                ytMode,
                ytQuality,
                artlistFormat,
                targetBinId: draftAutoImport ? activeBinId : null,
            })
            if (!res?.success) {
                setIsDownloading(false)
                if (res?.message) appendLog(res.message, 'error')
            }
        } catch (err) {
            setIsDownloading(false)
            appendLog(`Lỗi khởi chạy tải: ${String(err)}`, 'error')
        }
    }

    const handleCancelDownload = async () => {
        await invoke('downloader:cancel').catch(() => {})
        setIsDownloading(false)
    }

    const handleBrowseSaveDir = async () => {
        const res = await invoke<{ cancelled: boolean; state: DownloaderState }>(
            'downloader:browseSaveDir'
        ).catch(() => null)
        if (res && !res.cancelled && res.state) {
            syncDraftFromState(res.state)
        }
    }

    const handleBrowseTool = async (tool: 'ytdlp' | 'spotdl') => {
        const res = await invoke<{ cancelled: boolean; state: DownloaderState }>(
            'downloader:browseTool',
            { tool }
        ).catch(() => null)
        if (res && !res.cancelled && res.state) {
            syncDraftFromState(res.state)
        }
    }

    const handleSaveSettings = async () => {
        setSavingSettings(true)
        try {
            const updated = await invoke<DownloaderState>('downloader:saveConfig', {
                saveDirectory: draftSaveDir,
                spotdlPath: draftSpotdlPath,
                ytDlpPath: draftYtDlpPath,
                autoImportToBin: draftAutoImport,
                format: draftFormat,
                bitrate: draftBitrate,
                overwrite: draftOverwrite,
                lyrics: draftLyrics,
                artlistFormat,
                artlistToken: draftArtlistToken,
                musicbedToken: draftMusicbedToken,
            })
            if (updated) syncDraftFromState(updated)
            appendLog('Đã lưu cấu hình trình tải nhạc.', 'success')
            toastSuccess('Đã lưu cài đặt trình tải nhạc')
            setSavedFeedback(true)
            setTimeout(() => setSavedFeedback(false), 2200)
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            appendLog(`Lỗi lưu cài đặt: ${msg}`, 'error')
            toastError('Không thể lưu cài đặt', msg)
        } finally {
            setSavingSettings(false)
        }
    }

    const handleCopyToken = async () => {
        if (!state?.apiToken) return
        try {
            await navigator.clipboard.writeText(state.apiToken)
            setCopiedToken(true)
            setTimeout(() => setCopiedToken(false), 1800)
        } catch {
            // ignore clipboard failure
        }
    }

    const logColor = (level: LogLevel) => {
        switch (level) {
            case 'success':
                return 'text-[#1ed760]'
            case 'warn':
                return 'text-[#d6a24a]'
            case 'error':
                return 'text-[#e5676c]'
            default:
                return 'text-ink-2'
        }
    }

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            size="3xl"
            scrollBehavior="inside"
            backdrop="blur"
            classNames={{
                ...MODAL_BASE,
                header: 'border-b border-white/[0.08] px-6 py-4',
                body: 'px-6 py-5 gap-4',
                closeButton: 'text-ink-3 hover:text-ink hover:bg-white/[0.06] rounded-lg top-3.5 right-3.5',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center justify-between gap-3 pr-12">
                    <div className="flex items-center gap-3 min-w-0">
                        <IconTile icon={Download} size="md" />
                        <div className="flex flex-col min-w-0">
                            <span className={MODAL_TITLE}>Trình tải nhạc Z-Station</span>
                            <span className={MODAL_SUBTITLE}>
                                Spotify · YouTube MP3/MP4 · Artlist · Musicbed
                            </span>
                        </div>
                    </div>

                    <div
                        role="tablist"
                        aria-label="Chế độ trình tải nhạc"
                        className="flex items-center h-8 p-0.5 rounded-lg bg-[#0f1113] ring-1 ring-inset ring-white/[0.06] shrink-0"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === 'download'}
                            onClick={() => setTab('download')}
                            className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs transition-colors ${
                                tab === 'download'
                                    ? 'bg-[#25292e] text-ink font-medium shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                    : 'text-ink-3 hover:text-ink'
                            }`}
                        >
                            <Music className="size-3.5" />
                            Tải nhạc
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === 'settings'}
                            onClick={() => setTab('settings')}
                            className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs transition-colors ${
                                tab === 'settings'
                                    ? 'bg-[#25292e] text-ink font-medium shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                    : 'text-ink-3 hover:text-ink'
                            }`}
                        >
                            <Settings2 className="size-3.5" />
                            Cài đặt &amp; công cụ
                            {missingTools.length > 0 && (
                                <span className="size-1.5 rounded-full bg-[#d6a24a]" />
                            )}
                        </button>
                    </div>
                </ModalHeader>

                <ModalBody>
                    {tab === 'download' ? (
                        <div className="flex flex-col gap-4">
                            {missingTools.length > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d6a24a]/30 bg-[#d6a24a]/10 px-4 py-3">
                                    <div className="flex items-center gap-2.5 text-[12px] text-[#d6a24a]">
                                        <AlertTriangle className="size-4 shrink-0" />
                                        <span>
                                            Thiếu bộ công cụ: <strong>{missingTools.join(', ')}</strong>.
                                            Bấm cài tự động để tải đủ bộ cài MP3/MP4.
                                        </span>
                                    </div>
                                    <Button
                                        size="sm"
                                        radius="sm"
                                        isLoading={isInstallingTools}
                                        onPress={handleInstallTools}
                                        startContent={!isInstallingTools && <Wrench className="size-3.5" />}
                                        className="h-8 bg-[#d6a24a] hover:bg-[#e0b05c] px-3 text-xs font-semibold text-[#1a1204] transition-colors shrink-0"
                                    >
                                        Cài tự động
                                    </Button>
                                </div>
                            )}

                            {isInstallingTools && toolsProgress && (
                                <div className={`flex flex-col gap-1.5 ${MODAL_CARD} bg-canvas px-4 py-3`}>
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-ink-2">{toolsProgress.message}</span>
                                        <span className="font-mono font-semibold text-[#1ed760] tabular-nums">
                                            {toolsProgress.percent}%
                                        </span>
                                    </div>
                                    <Progress
                                        size="sm"
                                        value={toolsProgress.percent}
                                        classNames={{
                                            indicator: 'bg-[#1ed760]',
                                            track: 'bg-white/[0.08]',
                                        }}
                                    />
                                </div>
                            )}

                            {/* Source selector */}
                            <div
                                role="tablist"
                                aria-label="Nguồn tải nhạc"
                                className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-[#0f1113] ring-1 ring-inset ring-white/[0.06] self-start"
                            >
                                {SOURCE_OPTIONS.map((opt) => {
                                    const active = source === opt.key
                                    return (
                                        <Button
                                            key={opt.key}
                                            size="sm"
                                            radius="sm"
                                            variant="light"
                                            disableRipple
                                            onPress={() => setSource(opt.key)}
                                            className={`h-8 px-3 inline-flex items-center gap-1.5 text-xs transition-colors ${
                                                active
                                                    ? 'bg-[#25292e] text-ink font-medium shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                                    : 'bg-transparent text-ink-3 hover:text-ink hover:bg-white/[0.04]'
                                            }`}
                                        >
                                            {opt.key === 'youtube' && <Youtube className="size-3.5" />}
                                            {opt.key === 'spotify' && <Music className="size-3.5" />}
                                            {opt.key === 'auto' && <Sparkles className="size-3.5" />}
                                            {opt.label}
                                        </Button>
                                    )
                                })}
                            </div>

                            {/* URL Input + Action */}
                            <div className="flex items-center gap-2.5">
                                <Input
                                    value={url}
                                    onValueChange={setUrl}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !isDownloading) {
                                            handleStartDownload()
                                        }
                                    }}
                                    placeholder="Dán link Spotify, YouTube, Artlist hoặc Musicbed..."
                                    radius="sm"
                                    size="md"
                                    isClearable
                                    onClear={() => setUrl('')}
                                    classNames={{
                                        inputWrapper:
                                            'bg-white/[0.05] border border-white/[0.08] data-[hover=true]:bg-white/[0.07] group-data-[focus=true]:border-[#1ed760]/60 h-10 px-3.5',
                                        input: 'text-[13px] text-ink placeholder:text-ink-3',
                                    }}
                                />
                                {!isDownloading ? (
                                    <Button
                                        radius="sm"
                                        onPress={handleStartDownload}
                                        startContent={<Play className="size-3.5 fill-current" />}
                                        className="h-10 shrink-0 bg-[#1ed760] px-5 text-[13px] font-semibold text-[#04140a] hover:bg-[#3ae278] transition-colors"
                                    >
                                        Tải ngay
                                    </Button>
                                ) : (
                                    <Button
                                        radius="sm"
                                        onPress={handleCancelDownload}
                                        startContent={<Square className="size-3.5 fill-current" />}
                                        className="h-10 shrink-0 bg-[#e5676c] px-5 text-[13px] font-semibold text-[#1a0607] hover:bg-[#ee7a7f] transition-colors"
                                    >
                                        Dừng
                                    </Button>
                                )}
                            </div>

                            {/* Contextual Format Options + Auto-Import */}
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas px-4 py-3 border border-white/[0.06]">
                                <div className="flex flex-wrap items-center gap-3">
                                    {(effectiveSource === 'youtube' ||
                                        effectiveSource === 'auto') && (
                                        <>
                                            <div className="flex items-center gap-0.5 rounded-lg bg-white/[0.05] border border-white/[0.06] p-0.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setYtMode('mp3')}
                                                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                                        ytMode === 'mp3'
                                                            ? 'bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                                            : 'text-ink-3 hover:text-ink'
                                                    }`}
                                                >
                                                    YouTube MP3
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setYtMode('mp4')}
                                                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                                        ytMode === 'mp4'
                                                            ? 'bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                                            : 'text-ink-3 hover:text-ink'
                                                    }`}
                                                >
                                                    YouTube MP4
                                                </button>
                                            </div>
                                            {ytMode === 'mp4' && (
                                                <Select
                                                    aria-label="Chất lượng video"
                                                    size="sm"
                                                    selectedKeys={[ytQuality]}
                                                    onSelectionChange={(keys) => {
                                                        const v = Array.from(keys)[0] as
                                                            | 'best'
                                                            | '4k'
                                                            | '1080p'
                                                            | '720p'
                                                            | '480p'
                                                        if (v) setYtQuality(v)
                                                    }}
                                                    className="w-28"
                                                    classNames={{
                                                        trigger:
                                                            'bg-white/[0.05] border border-white/[0.08] h-8 min-h-8 rounded-lg',
                                                        value: 'text-xs text-ink',
                                                    }}
                                                >
                                                    <SelectItem key="best">Tốt nhất</SelectItem>
                                                    <SelectItem key="4k">4K</SelectItem>
                                                    <SelectItem key="1080p">1080p</SelectItem>
                                                    <SelectItem key="720p">720p</SelectItem>
                                                    <SelectItem key="480p">480p</SelectItem>
                                                </Select>
                                            )}
                                        </>
                                    )}

                                    {effectiveSource === 'artlist' && (
                                        <>
                                            <div className="flex items-center gap-0.5 rounded-lg bg-white/[0.05] border border-white/[0.06] p-0.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setArtlistFormat('aac')}
                                                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                                        artlistFormat === 'aac'
                                                            ? 'bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                                            : 'text-ink-3 hover:text-ink'
                                                    }`}
                                                >
                                                    Artlist AAC
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setArtlistFormat('mp3')}
                                                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                                        artlistFormat === 'mp3'
                                                            ? 'bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                                            : 'text-ink-3 hover:text-ink'
                                                    }`}
                                                >
                                                    Artlist MP3
                                                </button>
                                            </div>
                                            <Button
                                                size="sm"
                                                radius="sm"
                                                variant="flat"
                                                isLoading={artlistLoggingIn}
                                                onPress={async () => {
                                                    setArtlistLoggingIn(true)
                                                    try {
                                                        const res = await invoke<{
                                                            ok: boolean
                                                            token?: string
                                                            state?: DownloaderState
                                                        }>('downloader:artlistLogin')
                                                        if (res.ok && res.token) {
                                                            setDraftArtlistToken(res.token)
                                                            if (res.state) setState(res.state)
                                                            appendLog(
                                                                'Đã đăng nhập Artlist & tự động lưu token mới thành công',
                                                                'success'
                                                            )
                                                        }
                                                    } catch (err) {
                                                        appendLog(
                                                            `Lỗi đăng nhập Artlist: ${String(err)}`,
                                                            'error'
                                                        )
                                                    } finally {
                                                        setArtlistLoggingIn(false)
                                                    }
                                                }}
                                                className={`h-8 px-3 text-xs font-medium transition-colors ${
                                                    draftArtlistToken
                                                        ? 'bg-white/[0.06] text-ink-2 hover:text-ink border border-white/[0.08]'
                                                        : 'bg-[#1ed760]/12 text-[#1ed760] border border-[#1ed760]/35 hover:bg-[#1ed760]/20'
                                                }`}
                                            >
                                                {draftArtlistToken
                                                    ? 'Làm mới token'
                                                    : 'Đăng nhập Artlist'}
                                            </Button>
                                        </>
                                    )}

                                    <Switch
                                        size="sm"
                                        isSelected={draftAutoImport}
                                        onValueChange={(val) => {
                                            setDraftAutoImport(val)
                                            invoke('downloader:saveConfig', {
                                                autoImportToBin: val,
                                            }).catch(() => {})
                                        }}
                                        classNames={{
                                            wrapper: 'group-data-[selected=true]:bg-[#1ed760]',
                                            label: 'text-xs text-ink-2',
                                        }}
                                    >
                                        Tự thêm vào thư viện
                                        {activeBinName ? ` (${activeBinName})` : ''}
                                    </Switch>
                                </div>

                                <Button
                                    size="sm"
                                    radius="sm"
                                    variant="flat"
                                    onPress={() =>
                                        invoke('downloader:openSaveDir').catch(() => {})
                                    }
                                    startContent={<FolderOpen className="size-3.5" />}
                                    className="h-8 bg-white/[0.05] text-ink-2 hover:text-ink hover:bg-white/[0.08] text-xs font-medium border border-white/[0.06]"
                                >
                                    Mở thư mục tải
                                </Button>
                            </div>

                            {/* Live Console Box */}
                            <div className="flex flex-col rounded-xl border border-white/[0.06] bg-canvas overflow-hidden">
                                <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
                                    <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
                                        <Terminal className="size-3.5 text-ink-3" />
                                        Nhật ký tải xuống
                                        {isDownloading && (
                                            <span className="inline-block size-2 animate-pulse rounded-full bg-[#1ed760]" />
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setLogs([])}
                                        className="flex items-center gap-1 text-xs text-ink-3 hover:text-ink transition-colors"
                                    >
                                        <Trash2 className="size-3.5" />
                                        Xóa log
                                    </button>
                                </div>
                                <div className="h-52 overflow-y-auto px-3.5 py-2.5 font-mono text-[11.5px] leading-relaxed">
                                    {logs.length === 0 ? (
                                        <div className="flex h-full items-center justify-center text-ink-3">
                                            Sẵn sàng tải nhạc từ Spotify, YouTube, Artlist &amp; Musicbed
                                        </div>
                                    ) : (
                                        logs.map((entry) => (
                                            <div key={entry.id} className="flex gap-2">
                                                <span className="shrink-0 text-ink-3">
                                                    [{entry.time}]
                                                </span>
                                                <span className={logColor(entry.level)}>
                                                    {entry.message}
                                                </span>
                                            </div>
                                        ))
                                    )}
                                    <div ref={logEndRef} />
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-4">
                            {/* Tool Status Card */}
                            <div className="flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-canvas p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-[13px] font-semibold text-ink">
                                            Bộ công cụ tải nhạc
                                        </h4>
                                        <p className="mt-0.5 text-[11.5px] font-mono text-ink-3 break-all">
                                            {state?.toolStatus.toolsDir ||
                                                '%LOCALAPPDATA%\\Z-Station_Studio\\Tools'}
                                        </p>
                                    </div>
                                    <Button
                                        size="sm"
                                        radius="sm"
                                        isLoading={isInstallingTools}
                                        onPress={handleInstallTools}
                                        startContent={
                                            !isInstallingTools && <Wrench className="size-3.5" />
                                        }
                                        className="h-8 bg-[#1ed760] hover:bg-[#3ae278] px-3 text-xs font-semibold text-[#04140a] transition-colors shrink-0"
                                    >
                                        Cài / cập nhật tự động
                                    </Button>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    {[
                                        {
                                            name: 'yt-dlp.exe',
                                            ok: Boolean(state?.toolStatus.ytDlpOk),
                                        },
                                        {
                                            name: 'spotdl.exe',
                                            ok: Boolean(state?.toolStatus.spotdlOk),
                                        },
                                        {
                                            name: 'ffmpeg.exe',
                                            ok: Boolean(state?.toolStatus.ffmpegOk),
                                        },
                                    ].map((tool) => (
                                        <Chip
                                            key={tool.name}
                                            size="sm"
                                            radius="sm"
                                            variant="flat"
                                            startContent={
                                                tool.ok ? (
                                                    <CheckCircle2 className="size-3.5" />
                                                ) : (
                                                    <AlertTriangle className="size-3.5" />
                                                )
                                            }
                                            classNames={{
                                                base:
                                                    tool.ok
                                                        ? 'bg-[#4cc38a]/12 text-[#4cc38a] border border-[#4cc38a]/25 h-7 rounded-md'
                                                        : 'bg-[#d6a24a]/12 text-[#d6a24a] border border-[#d6a24a]/25 h-7 rounded-md',
                                                content: 'text-xs font-mono',
                                            }}
                                        >
                                            {tool.name}: {tool.ok ? 'Sẵn sàng' : 'Chưa có'}
                                        </Chip>
                                    ))}
                                </div>

                                {isInstallingTools && toolsProgress && (
                                    <Progress
                                        size="sm"
                                        value={toolsProgress.percent}
                                        label={toolsProgress.message}
                                        showValueLabel
                                        classNames={{
                                            indicator: 'bg-[#1ed760]',
                                            track: 'bg-[#25292e]',
                                            label: 'text-[11.5px] text-ink-2',
                                            value: 'text-[11.5px] font-mono text-[#1ed760]',
                                        }}
                                    />
                                )}
                            </div>

                            {/* Paths */}
                            <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/[0.06] bg-canvas p-4">
                                <div className="flex items-end gap-2">
                                    <Input
                                        label="Thư mục lưu nhạc tải về"
                                        labelPlacement="outside"
                                        value={draftSaveDir}
                                        onValueChange={setDraftSaveDir}
                                        size="sm"
                                        radius="sm"
                                        classNames={{
                                            label: 'text-[11.5px] text-ink-2',
                                            inputWrapper: 'bg-white/[0.05] border border-white/[0.08]',
                                            input: 'text-xs text-ink',
                                        }}
                                    />
                                    <Button
                                        size="sm"
                                        radius="sm"
                                        onPress={handleBrowseSaveDir}
                                        className="h-8 bg-white/[0.06] text-ink hover:bg-white/[0.10] text-xs font-medium border border-white/[0.08] transition-colors shrink-0"
                                    >
                                        Chọn...
                                    </Button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="flex items-end gap-2">
                                        <Input
                                            label="Đường dẫn yt-dlp.exe"
                                            labelPlacement="outside"
                                            value={draftYtDlpPath}
                                            onValueChange={setDraftYtDlpPath}
                                            size="sm"
                                            radius="sm"
                                            classNames={{
                                                label: 'text-[11.5px] text-ink-2',
                                                inputWrapper:
                                                    'bg-white/[0.05] border border-white/[0.08]',
                                                input: 'text-xs text-ink',
                                            }}
                                        />
                                        <Button
                                            size="sm"
                                            radius="sm"
                                            onPress={() => handleBrowseTool('ytdlp')}
                                            className="h-8 bg-white/[0.06] text-ink hover:bg-white/[0.10] text-xs font-medium border border-white/[0.08] transition-colors shrink-0"
                                        >
                                            Chọn
                                        </Button>
                                    </div>
                                    <div className="flex items-end gap-2">
                                        <Input
                                            label="Đường dẫn spotdl.exe"
                                            labelPlacement="outside"
                                            value={draftSpotdlPath}
                                            onValueChange={setDraftSpotdlPath}
                                            size="sm"
                                            radius="sm"
                                            classNames={{
                                                label: 'text-[11.5px] text-ink-2',
                                                inputWrapper:
                                                    'bg-white/[0.05] border border-white/[0.08]',
                                                input: 'text-xs text-ink',
                                            }}
                                        />
                                        <Button
                                            size="sm"
                                            radius="sm"
                                            onPress={() => handleBrowseTool('spotdl')}
                                            className="h-8 bg-white/[0.06] text-ink hover:bg-white/[0.10] text-xs font-medium border border-white/[0.08] transition-colors shrink-0"
                                        >
                                            Chọn
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            {/* Spotify & Tokens */}
                            <div className="flex flex-col gap-4 rounded-xl border border-white/[0.06] bg-canvas p-4">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="flex flex-col gap-1.5">
                                        <span className="text-[11.5px] text-ink-2">Định dạng Spotify</span>
                                        <Select
                                            aria-label="Định dạng Spotify"
                                            size="sm"
                                            selectedKeys={[draftFormat]}
                                            onSelectionChange={(k) => {
                                                const v = Array.from(k)[0] as string
                                                if (v) setDraftFormat(v)
                                            }}
                                            classNames={{
                                                trigger: 'bg-white/[0.05] border border-white/[0.08] rounded-lg min-h-8 h-8',
                                                value: 'text-xs text-ink',
                                            }}
                                        >
                                            <SelectItem key="mp3">MP3</SelectItem>
                                            <SelectItem key="flac">FLAC</SelectItem>
                                            <SelectItem key="m4a">M4A</SelectItem>
                                            <SelectItem key="opus">OPUS</SelectItem>
                                            <SelectItem key="wav">WAV</SelectItem>
                                        </Select>
                                    </div>
                                    <div className="flex flex-col gap-1.5">
                                        <span className="text-[11.5px] text-ink-2">Bitrate</span>
                                        <Select
                                            aria-label="Bitrate"
                                            size="sm"
                                            selectedKeys={[draftBitrate]}
                                            onSelectionChange={(k) => {
                                                const v = Array.from(k)[0] as string
                                                if (v) setDraftBitrate(v)
                                            }}
                                            classNames={{
                                                trigger: 'bg-white/[0.05] border border-white/[0.08] rounded-lg min-h-8 h-8',
                                                value: 'text-xs text-ink',
                                            }}
                                        >
                                            <SelectItem key="auto">Tự động (Auto)</SelectItem>
                                            <SelectItem key="320k">320k</SelectItem>
                                            <SelectItem key="256k">256k</SelectItem>
                                            <SelectItem key="192k">192k</SelectItem>
                                            <SelectItem key="128k">128k</SelectItem>
                                            <SelectItem key="disable">Gốc (Disable)</SelectItem>
                                        </Select>
                                    </div>
                                    <div className="flex flex-col gap-1.5">
                                        <span className="text-[11.5px] text-ink-2">Khi trùng file</span>
                                        <Select
                                            aria-label="Khi trùng file"
                                            size="sm"
                                            selectedKeys={[draftOverwrite]}
                                            onSelectionChange={(k) => {
                                                const v = Array.from(k)[0] as string
                                                if (v) setDraftOverwrite(v)
                                            }}
                                            classNames={{
                                                trigger: 'bg-white/[0.05] border border-white/[0.08] rounded-lg min-h-8 h-8',
                                                value: 'text-xs text-ink',
                                            }}
                                        >
                                            <SelectItem key="skip">Bỏ qua (Skip)</SelectItem>
                                            <SelectItem key="force">Ghi đè (Force)</SelectItem>
                                            <SelectItem key="metadata">Chỉ cập nhật tag</SelectItem>
                                        </Select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="flex flex-col gap-1.5 min-w-0">
                                        <span className="text-[11.5px] text-ink-2">
                                            Artlist token (tự động lấy khi đăng nhập)
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <Input
                                                aria-label="Artlist token"
                                                type="password"
                                                value={draftArtlistToken}
                                                onValueChange={setDraftArtlistToken}
                                                size="sm"
                                                radius="sm"
                                                placeholder="Chưa có token"
                                                classNames={{
                                                    inputWrapper: 'bg-white/[0.05] border border-white/[0.08]',
                                                    input: 'text-xs text-ink placeholder:text-ink-3',
                                                }}
                                            />
                                            <Button
                                                size="sm"
                                                radius="sm"
                                                isLoading={artlistLoggingIn}
                                                onPress={async () => {
                                                    setArtlistLoggingIn(true)
                                                    try {
                                                        const res = await invoke<{
                                                            ok: boolean
                                                            cancelled?: boolean
                                                            token?: string
                                                            state?: DownloaderState
                                                        }>('downloader:artlistLogin')
                                                        if (res.ok && res.token) {
                                                            setDraftArtlistToken(res.token)
                                                            if (res.state) setState(res.state)
                                                            appendLog(
                                                                'Đã đăng nhập Artlist & tự động lưu token mới thành công',
                                                                'success'
                                                            )
                                                        }
                                                    } catch (err) {
                                                        appendLog(
                                                            `Lỗi đăng nhập Artlist: ${String(err)}`,
                                                            'error'
                                                        )
                                                    } finally {
                                                        setArtlistLoggingIn(false)
                                                    }
                                                }}
                                                className="h-8 px-3 text-xs font-semibold bg-[#1ed760] text-[#04140a] hover:bg-[#3ae278] transition-colors shrink-0"
                                            >
                                                {draftArtlistToken ? 'Làm mới token' : 'Đăng nhập Artlist'}
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="flex flex-col gap-2 min-w-0">
                                        <div className="flex flex-col gap-1.5">
                                            <span className="text-[11.5px] text-ink-2">Musicbed token (tuỳ chọn)</span>
                                            <Input
                                                aria-label="Musicbed token"
                                                type="password"
                                                value={draftMusicbedToken}
                                                onValueChange={setDraftMusicbedToken}
                                                size="sm"
                                                radius="sm"
                                                placeholder="Chưa có token"
                                                classNames={{
                                                    inputWrapper: 'bg-white/[0.05] border border-white/[0.08]',
                                                    input: 'text-xs text-ink placeholder:text-ink-3',
                                                }}
                                            />
                                        </div>
                                        <div className="flex items-center h-8">
                                            <Switch
                                                size="sm"
                                                isSelected={draftLyrics}
                                                onValueChange={setDraftLyrics}
                                                classNames={{
                                                    wrapper: 'group-data-[selected=true]:bg-[#1ed760]',
                                                    label: 'text-xs text-ink-2',
                                                }}
                                            >
                                                Tải lời bài hát
                                            </Switch>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Extension API + Save */}
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-canvas px-4 py-3">
                                <div className="flex items-center gap-2 text-xs text-ink-2">
                                    <span>
                                        Chrome extension API:{' '}
                                        <code className="text-[#1ed760]">
                                            127.0.0.1:{state?.apiPort ?? 5500}
                                        </code>
                                    </span>
                                    <Button
                                        size="sm"
                                        radius="sm"
                                        variant="flat"
                                        onPress={handleCopyToken}
                                        startContent={
                                            copiedToken ? (
                                                <Check className="size-3 text-[#1ed760]" />
                                            ) : (
                                                <Copy className="size-3" />
                                            )
                                        }
                                        className="h-7 bg-white/[0.06] text-xs text-ink-2 hover:text-ink border border-white/[0.08]"
                                    >
                                        {copiedToken ? 'Đã chép token' : 'Chép API token'}
                                    </Button>
                                </div>

                                <Button
                                    size="sm"
                                    radius="sm"
                                    isLoading={savingSettings}
                                    onPress={handleSaveSettings}
                                    startContent={
                                        !savingSettings && savedFeedback ? (
                                            <Check className="size-3.5" />
                                        ) : undefined
                                    }
                                    className="h-8 bg-[#1ed760] hover:bg-[#3ae278] px-4 text-xs font-semibold text-[#04140a] transition-colors"
                                >
                                    {savedFeedback ? 'Đã lưu' : 'Lưu cài đặt'}
                                </Button>
                            </div>
                        </div>
                    )}
                </ModalBody>
            </ModalContent>
        </Modal>
    )
}
