import { type DragEvent, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FolderPlus as FolderPlusIcon } from '@zappicon/react'
import {
    Eye,
    ExternalLink,
    FolderInput,
    FolderOpen,
    FolderPlus,
    Link2,
    Pencil,
    Play,
    RefreshCw,
    Tag,
    Trash2,
} from 'lucide-react'
import { ContextMenu, type ContextMenuItem } from './components/ContextMenu'
import { HeaderBar } from './components/HeaderBar'
import { IconTile } from './components/look/IconTile'
import { Panel } from './components/look/Panel'
import { MediaList } from './components/MediaList'
import { MediaToolbar } from './components/MediaToolbar'
import { BinLinkModal } from './components/modals/BinLinkModal'
import { CacheManagerModal } from './components/modals/CacheManagerModal'
import { DownloaderModal } from './components/modals/DownloaderModal'
import { MediaPreviewModal } from './components/modals/MediaPreviewModal'
import { PickBinModal } from './components/modals/PickBinModal'
import { QuickTagDrawer } from './components/modals/QuickTagDrawer'
import { RelinkBinsModal } from './components/modals/RelinkBinsModal'
import { ShortcutsModal } from './components/modals/ShortcutsModal'
import { TagManagerModal } from './components/modals/TagManagerModal'
import { UpdateModal } from './components/modals/UpdateModal'
import {
    formatSelectedKeyPill,
    type KeyScanProgress,
    PianoKeyFilter,
} from './components/PianoKeyFilter'
import { PlayerDock } from './components/PlayerDock'
import { Sidebar } from './components/Sidebar'
import { TagStrip } from './components/TagStrip'
import { ThumbnailGrid } from './components/ThumbnailGrid'
import { toastError, toastSuccess } from './components/toast'
import { invoke, onBridgeEvent, postExternalDrop } from './lib/bridge'
import type {
    AppState,
    BinDropPosition,
    BinNode,
    KeyMode,
    MediaItem,
    MediaType,
    PlayerState,
    QueryParams,
    QueryResult,
    SortField,
} from './lib/types'

function findBinName(bins: BinNode[], id: string | null): string | null {
    if (!id) return null
    for (const b of bins) {
        if (b.id === id) return b.name
        const child = findBinName(b.children, id)
        if (child) return child
    }
    return null
}

const EMPTY_APP_STATE: AppState = {
    version: '3.0.0',
    alwaysOnTop: true,
    autoPreview: true,
    volume: 1,
    isMuted: false,
    isLooping: false,
    cacheSizeText: '0 KB',
    hasUpdateAvailable: false,
    totalFiles: 0,
    untaggedCount: 0,
    allTags: [],
    bins: [],
}

const EMPTY_QUERY_RESULT: QueryResult = {
    items: [],
    subfolders: [],
    totalCount: 0,
    filteredCount: 0,
    untaggedCount: 0,
    breadcrumb: [{ id: null, name: 'Thư viện gốc' }],
}

export default function App() {
    const [appState, setAppState] = useState<AppState>(EMPTY_APP_STATE)
    const [queryResult, setQueryResult] = useState<QueryResult>(EMPTY_QUERY_RESULT)
    const [playerState, setPlayerState] = useState<PlayerState>({
        filePath: null,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        peaks: null,
        inSec: 0,
        outSec: 0,
    })

    const [sidebarOpen, setSidebarOpen] = useState(true)
    const [quickTagOpen, setQuickTagOpen] = useState(false)
    const [tagsModalOpen, setTagsModalOpen] = useState(false)
    const [cacheModalOpen, setCacheModalOpen] = useState(false)
    const [updateModalOpen, setUpdateModalOpen] = useState(false)
    const [downloaderModalOpen, setDownloaderModalOpen] = useState(false)
    const [relinkModalOpen, setRelinkModalOpen] = useState(false)
    const [pickBinModalOpen, setPickBinModalOpen] = useState(false)
    const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false)
    const [binLinkTarget, setBinLinkTarget] = useState<BinNode | null>(null)
    const [previewItem, setPreviewItem] = useState<MediaItem | null>(null)
    const [contextMenu, setContextMenu] = useState<{
        x: number
        y: number
        items: ContextMenuItem[]
    } | null>(null)

    const [rescanning, setRescanning] = useState(false)
    const [isThumbnailMode, setIsThumbnailMode] = useState(false)
    const [thumbSize, setThumbSize] = useState(230)
    const [editingBinId, setEditingBinId] = useState<string | null>(null)
    const [externalDropHover, setExternalDropHover] = useState(false)
    const isDraggingOutRef = useRef(false)
    const dragHoverTimerRef = useRef<number | null>(null)

    // Query filters
    const [selectedBinId, setSelectedBinId] = useState<string | null>(null)
    const [includeSubfolders, setIncludeSubfolders] = useState(false)
    const [search, setSearch] = useState('')
    const [selectedTags, setSelectedTags] = useState<string[]>([])
    const [untaggedOnly, setUntaggedOnly] = useState(false)
    const [tagLogicAnd, setTagLogicAnd] = useState(true)
    const [mediaType, setMediaType] = useState<MediaType>('all')
    const [pianoOpen, setPianoOpen] = useState(false)
    const [keyRoot, setKeyRoot] = useState<number | null>(null)
    const [keyMode, setKeyMode] = useState<KeyMode>('all')
    const [includeRelativeKey, setIncludeRelativeKey] = useState(true)
    const [keyScanProgress, setKeyScanProgress] = useState<KeyScanProgress | null>(null)
    const [sortBy, setSortBy] = useState<SortField>('name')
    const [sortDesc, setSortDesc] = useState(false)

    // Selection
    const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set())
    const [activeItemPath, setActiveItemPath] = useState<string | null>(null)
    const lastClickedIdxRef = useRef<number>(-1)
    const searchInputRef = useRef<HTMLInputElement>(null)

    const currentQuery: QueryParams = useMemo(
        () => ({
            folderId: selectedBinId,
            includeSubfolders,
            search,
            tags: selectedTags,
            untaggedOnly,
            tagLogicAnd,
            mediaType,
            keyRoot,
            keyMode,
            includeRelativeKey,
            sortBy,
            sortDesc,
        }),
        [
            selectedBinId,
            includeSubfolders,
            search,
            selectedTags,
            untaggedOnly,
            tagLogicAnd,
            mediaType,
            keyRoot,
            keyMode,
            includeRelativeKey,
            sortBy,
            sortDesc,
        ]
    )

    const runQuery = useCallback(async (q: QueryParams) => {
        try {
            const res = await invoke<QueryResult>('library:query', q)
            setQueryResult(res)
        } catch (err) {
            toastError('Không thể lọc thư viện', String(err))
        }
    }, [])

    // Initial bootstrap
    useEffect(() => {
        invoke<{
            appState: AppState
            queryResult: QueryResult
            playerState: PlayerState
        }>('app:init')
            .then((res) => {
                setAppState(res.appState)
                setQueryResult(res.queryResult)
                if (res.playerState) setPlayerState(res.playerState)
            })
            .catch((err) => toastError('Lỗi khởi tạo ứng dụng', String(err)))
    }, [])

    // Re-query whenever filters change (after initial load)
    const firstQueryMount = useRef(true)
    useEffect(() => {
        if (firstQueryMount.current) {
            firstQueryMount.current = false
            return
        }
        const t = window.setTimeout(() => {
            void runQuery(currentQuery)
        }, 40)
        return () => window.clearTimeout(t)
    }, [currentQuery, runQuery])

    // Real-time push events from C# Backend
    useEffect(() => {
        const unsubs = [
            onBridgeEvent<{ currentTime: number; duration: number }>('player:position', (p) => {
                setPlayerState((prev) => ({
                    ...prev,
                    currentTime: p.currentTime,
                    duration: p.duration > 0 ? p.duration : prev.duration,
                }))
            }),
            onBridgeEvent('player:stopped', () => {
                setPlayerState((prev) => ({ ...prev, isPlaying: false }))
            }),
            onBridgeEvent<{ filePath: string; peaks: number[]; duration: number }>(
                'player:waveform',
                (p) => {
                    setPlayerState((prev) => {
                        if (prev.filePath !== p.filePath) return prev
                        return {
                            ...prev,
                            peaks: p.peaks,
                            duration: p.duration > 0 ? p.duration : prev.duration,
                        }
                    })
                }
            ),
            onBridgeEvent<{ filePath: string; thumbUrl: string; resolutionBadge?: string; duration?: number; durationText?: string }>(
                'media:thumbReady',
                (p) => {
                    setQueryResult((prev) => ({
                        ...prev,
                        items: prev.items.map((it) =>
                            it.filePath === p.filePath
                                ? {
                                      ...it,
                                      thumbUrl: p.thumbUrl,
                                      hasThumb: true,
                                      resolutionBadge: p.resolutionBadge || it.resolutionBadge,
                                      duration: p.duration && p.duration > 0 ? p.duration : it.duration,
                                      durationText: p.durationText || it.durationText,
                                  }
                                : it
                        ),
                    }))
                }
            ),
            onBridgeEvent<{ filePath: string; isCloudOnly: boolean }>('media:cloudStatus', (p) => {
                setQueryResult((prev) => ({
                    ...prev,
                    items: prev.items.map((it) =>
                        it.filePath === p.filePath ? { ...it, isCloudOnly: p.isCloudOnly } : it
                    ),
                }))
            }),
            onBridgeEvent<{ cacheSizeText: string }>('cache:sizeUpdated', (p) => {
                if (p?.cacheSizeText) {
                    setAppState((prev) => ({ ...prev, cacheSizeText: p.cacheSizeText }))
                }
            }),
            onBridgeEvent<{ filePath: string; stripUrl: string }>('media:stripReady', (p) => {
                setQueryResult((prev) => ({
                    ...prev,
                    items: prev.items.map((it) =>
                        it.filePath === p.filePath ? { ...it, stripUrl: p.stripUrl, hasStrip: true } : it
                    ),
                }))
            }),
            onBridgeEvent<AppState>('library:changed', (nextState) => {
                setAppState(nextState)
                void runQuery(currentQuery)
            }),
            onBridgeEvent<{ hasUpdateAvailable: boolean; latestVersion?: string }>(
                'update:status',
                (u) => {
                    setAppState((prev) => ({
                        ...prev,
                        hasUpdateAvailable: u.hasUpdateAvailable,
                        latestVersion: u.latestVersion,
                    }))
                }
            ),
            onBridgeEvent<KeyScanProgress>('keys:progress', (p) => {
                setKeyScanProgress(p)
            }),
            onBridgeEvent<{
                uiScaleMode: 'auto' | 'manual'
                uiZoomFactor: number
                effectiveZoomFactor: number
                displayLabel: string
                displayDpiPercent: number
            }>('app:displayScaleChanged', (ds) => {
                setAppState((prev) => ({
                    ...prev,
                    uiScaleMode: ds.uiScaleMode,
                    uiZoomFactor: ds.uiZoomFactor,
                    effectiveZoomFactor: ds.effectiveZoomFactor,
                    displayLabel: ds.displayLabel,
                    displayDpiPercent: ds.displayDpiPercent,
                }))
            }),
            onBridgeEvent<{
                processed: number
                total: number
                detected: number
                cancelled: boolean
            }>('keys:done', (res) => {
                setKeyScanProgress(null)
                void runQuery(currentQuery)
                if (res.cancelled) {
                    toastSuccess(`Đã dừng dò gam (${res.processed}/${res.total}, nhận diện +${res.detected})`)
                } else if (res.total > 0) {
                    toastSuccess(`Dò gam FFT xong: nhận diện được ${res.detected}/${res.total} file`)
                } else {
                    toastSuccess('Tất cả file trên máy trong thư mục này đã được kiểm tra gam')
                }
            }),
        ]
        return () => unsubs.forEach((fn) => fn())
    }, [currentQuery, runQuery])

    const activeItem = useMemo(
        () => queryResult.items.find((i) => i.filePath === activeItemPath) ?? null,
        [queryResult.items, activeItemPath]
    )

    const loadAndSelectItem = useCallback(
        async (item: MediaItem, autoPlay: boolean) => {
            setActiveItemPath(item.filePath)
            if (item.mediaType === 'audio' || item.mediaType === 'video') {
                try {
                    const ps = await invoke<PlayerState>('player:load', {
                        filePath: item.filePath,
                        autoPlay,
                    })
                    setPlayerState(ps)
                } catch (err) {
                    toastError('Không thể tải file', String(err))
                }
            } else {
                setPlayerState({
                    filePath: item.filePath,
                    isPlaying: false,
                    currentTime: 0,
                    duration: 0,
                    peaks: null,
                    inSec: 0,
                    outSec: 0,
                })
                if (!item.hasThumb || item.isCloudOnly) {
                    void invoke('media:requestThumb', {
                        filePath: item.filePath,
                        allowCloudHydrate: true,
                    })
                }
            }
        },
        []
    )

    const handleItemClick = useCallback(
        (item: MediaItem, index: number, ev: MouseEvent) => {
            const list = queryResult.items
            setSelectedPaths((prev) => {
                const next = new Set(prev)
                if (ev.shiftKey && lastClickedIdxRef.current >= 0) {
                    const start = Math.min(lastClickedIdxRef.current, index)
                    const end = Math.max(lastClickedIdxRef.current, index)
                    if (!ev.ctrlKey && !ev.metaKey) next.clear()
                    for (let i = start; i <= end; i++) {
                        if (list[i]) next.add(list[i].filePath)
                    }
                } else if (ev.ctrlKey || ev.metaKey) {
                    if (next.has(item.filePath)) next.delete(item.filePath)
                    else next.add(item.filePath)
                } else {
                    next.clear()
                    next.add(item.filePath)
                }
                return next
            })
            lastClickedIdxRef.current = index
            void loadAndSelectItem(item, appState.autoPreview)
        },
        [queryResult.items, appState.autoPreview, loadAndSelectItem]
    )

    const handleItemDoubleClick = useCallback(
        (item: MediaItem) => {
            if (item.mediaType !== 'audio') {
                setPreviewItem(item)
                if (!item.hasThumb || item.isCloudOnly) {
                    void invoke('media:requestThumb', {
                        filePath: item.filePath,
                        allowCloudHydrate: true,
                    })
                }
                return
            }
            void loadAndSelectItem(item, true)
        },
        [loadAndSelectItem]
    )

    const handleTogglePlayItem = useCallback(
        async (item: MediaItem) => {
            if (playerState.filePath === item.filePath) {
                const res = await invoke<{ isPlaying: boolean }>('player:toggle')
                setPlayerState((prev) => ({ ...prev, isPlaying: res.isPlaying }))
            } else {
                setSelectedPaths(new Set([item.filePath]))
                await loadAndSelectItem(item, true)
            }
        },
        [playerState.filePath, loadAndSelectItem]
    )

    const handleStartDrag = useCallback(
        (item?: MediaItem) => {
            const paths =
                item && !selectedPaths.has(item.filePath)
                    ? [item.filePath]
                    : selectedPaths.size > 0
                      ? Array.from(selectedPaths)
                      : activeItemPath
                        ? [activeItemPath]
                        : []
            if (paths.length === 0) return
            isDraggingOutRef.current = true
            setExternalDropHover(false)
            void invoke('drag:startFiles', {
                filePaths: paths,
                useTrim: paths.length === 1 && playerState.outSec > playerState.inSec,
            }).finally(() => {
                setTimeout(() => {
                    isDraggingOutRef.current = false
                    setExternalDropHover(false)
                }, 150)
            })
        },
        [selectedPaths, activeItemPath, playerState.inSec, playerState.outSec]
    )

    const handleDeleteSelected = useCallback(async () => {
        if (selectedPaths.size === 0) return
        try {
            const res = await invoke<{ appState: AppState; removedCount: number }>('media:delete', {
                filePaths: Array.from(selectedPaths),
                targetFolderId: selectedBinId,
            })
            if (res.appState) setAppState(res.appState)
            if (res.removedCount > 0) {
                setSelectedPaths(new Set())
                toastSuccess(`Đã gỡ ${res.removedCount} mục`)
                void runQuery(currentQuery)
            }
        } catch (err) {
            toastError('Lỗi khi xóa mục đã chọn', String(err))
        }
    }, [selectedPaths, selectedBinId, currentQuery, runQuery])

    const handleToggleSelectAll = useCallback(() => {
        if (queryResult.items.length === 0) return
        if (selectedPaths.size >= queryResult.items.length) {
            setSelectedPaths(new Set())
        } else {
            setSelectedPaths(new Set(queryResult.items.map((i) => i.filePath)))
        }
    }, [queryResult.items, selectedPaths.size])

    const handleRefreshView = useCallback(async () => {
        setRescanning(true)
        try {
            const res = await invoke<{ appState: AppState; queryResult: QueryResult }>(
                'app:refreshView',
                { query: currentQuery }
            )
            setAppState(res.appState)
            setQueryResult(res.queryResult)
            toastSuccess('Đã làm mới thư viện')
        } catch (err) {
            toastError('Làm mới thất bại', String(err))
        } finally {
            setRescanning(false)
        }
    }, [currentQuery])

    const handleTogglePlayerPlay = useCallback(async () => {
        if (!activeItem) return
        if (playerState.filePath !== activeItem.filePath) {
            await loadAndSelectItem(activeItem, true)
            return
        }
        const res = await invoke<{ isPlaying: boolean }>('player:toggle')
        setPlayerState((prev) => ({ ...prev, isPlaying: res.isPlaying }))
    }, [activeItem, playerState.filePath, loadAndSelectItem])

    const handleToggleLoop = useCallback(async () => {
        const next = !appState.isLooping
        setAppState((prev) => ({ ...prev, isLooping: next }))
        await invoke('player:setLoop', { looping: next })
    }, [appState.isLooping])

    const handleSetDisplayScale = useCallback(
        async (mode: 'auto' | 'manual', zoomFactor?: number) => {
            try {
                const res = await invoke<{
                    uiScaleMode: 'auto' | 'manual'
                    uiZoomFactor: number
                    effectiveZoomFactor: number
                    displayLabel: string
                    displayDpiPercent: number
                }>('app:setDisplayScale', { mode, zoomFactor })
                setAppState((prev) => ({
                    ...prev,
                    uiScaleMode: res.uiScaleMode,
                    uiZoomFactor: res.uiZoomFactor,
                    effectiveZoomFactor: res.effectiveZoomFactor,
                    displayLabel: res.displayLabel,
                    displayDpiPercent: res.displayDpiPercent,
                }))
            } catch (err) {
                toastError('Kh?ng th? ??i t? l? hi?n th?', String(err))
            }
        },
        []
    )

    // Global Keyboard Shortcuts
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null
            const isTyping =
                target?.tagName === 'INPUT' ||
                target?.tagName === 'TEXTAREA' ||
                target?.isContentEditable

            if (e.ctrlKey && (e.key === '=' || e.key === '+')) {
                e.preventDefault()
                const cur = appState.effectiveZoomFactor ?? 1
                const next = Math.min(1.75, Math.round((cur + 0.05) * 20) / 20)
                void handleSetDisplayScale('manual', next)
                return
            }
            if (e.ctrlKey && e.key === '-') {
                e.preventDefault()
                const cur = appState.effectiveZoomFactor ?? 1
                const next = Math.max(0.85, Math.round((cur - 0.05) * 20) / 20)
                void handleSetDisplayScale('manual', next)
                return
            }
            if (e.ctrlKey && e.key === '0') {
                e.preventDefault()
                void handleSetDisplayScale('auto')
                return
            }

            if (e.ctrlKey && e.key.toLowerCase() === 'f') {
                e.preventDefault()
                searchInputRef.current?.focus()
                searchInputRef.current?.select()
                return
            }
            if (e.ctrlKey && e.key.toLowerCase() === 'b') {
                e.preventDefault()
                setSidebarOpen((v) => !v)
                return
            }
            if (e.ctrlKey && e.key.toLowerCase() === 't') {
                e.preventDefault()
                setQuickTagOpen((v) => !v)
                return
            }
            if (e.ctrlKey && e.key.toLowerCase() === 'n') {
                e.preventDefault()
                void invoke<{ appState: AppState; createdId: string }>('bin:create', {
                    parentId: selectedBinId,
                }).then((r) => {
                    setAppState(r.appState)
                    setEditingBinId(r.createdId)
                })
                return
            }
            if ((e.ctrlKey && e.key.toLowerCase() === 'r') || e.key === 'F5') {
                e.preventDefault()
                void handleRefreshView()
                return
            }
            if (e.key === 'F1') {
                e.preventDefault()
                setShortcutsModalOpen((v) => !v)
                return
            }

            if (isTyping) {
                if (e.key === 'Escape' && search) {
                    setSearch('')
                }
                return
            }

            if (e.code === 'Space') {
                e.preventDefault()
                void handleTogglePlayerPlay()
            } else if (e.key.toLowerCase() === 'l') {
                e.preventDefault()
                void handleToggleLoop()
            } else if (e.ctrlKey && e.key.toLowerCase() === 'a') {
                e.preventDefault()
                handleToggleSelectAll()
            } else if (e.key === 'Delete') {
                e.preventDefault()
                void handleDeleteSelected()
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (queryResult.items.length === 0) return
                e.preventDefault()
                const curIdx = queryResult.items.findIndex((i) => i.filePath === activeItemPath)
                const nextIdx =
                    e.key === 'ArrowDown'
                        ? Math.min(queryResult.items.length - 1, curIdx + 1)
                        : Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)
                const nextItem = queryResult.items[nextIdx]
                if (nextItem) {
                    setSelectedPaths(new Set([nextItem.filePath]))
                    lastClickedIdxRef.current = nextIdx
                    void loadAndSelectItem(nextItem, appState.autoPreview)
                }
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [
        search,
        selectedBinId,
        queryResult.items,
        activeItemPath,
        appState.autoPreview,
        appState.effectiveZoomFactor,
        handleSetDisplayScale,
        handleRefreshView,
        handleTogglePlayerPlay,
        handleToggleLoop,
        handleToggleSelectAll,
        handleDeleteSelected,
        loadAndSelectItem,
    ])

    const selectedItems = useMemo(() => {
        if (selectedPaths.size === 0) {
            return activeItem ? [activeItem] : []
        }
        return queryResult.items.filter((i) => selectedPaths.has(i.filePath))
    }, [queryResult.items, selectedPaths, activeItem])

    const handleAssignTag = useCallback(
        async (filePaths: string[], tag: string, add: boolean) => {
            const targetSet = new Set(filePaths)
            const trimmed = tag.trim()
            if (trimmed && targetSet.size > 0) {
                setQueryResult((prev) => ({
                    ...prev,
                    items: prev.items.map((it) => {
                        if (!targetSet.has(it.filePath)) return it
                        const next = add
                            ? it.tags.some((t) => t.toLowerCase() === trimmed.toLowerCase())
                                ? it.tags
                                : [...it.tags, trimmed]
                            : it.tags.filter((t) => t.toLowerCase() !== trimmed.toLowerCase())
                        return { ...it, tags: next }
                    }),
                }))
            }
            try {
                const res = await invoke<{
                    appState: AppState
                    updatedItems: Array<{ filePath: string; tags: string[] }>
                }>('tags:assign', { filePaths, tag, add })
                setAppState(res.appState)
                if (res.updatedItems?.length) {
                    const map = new Map(res.updatedItems.map((u) => [u.filePath, u.tags]))
                    setQueryResult((prev) => ({
                        ...prev,
                        items: prev.items.map((it) =>
                            map.has(it.filePath) ? { ...it, tags: map.get(it.filePath)! } : it
                        ),
                    }))
                }
            } catch (err) {
                toastError('Không thể cập nhật Tag', String(err))
            }
        },
        []
    )

    const handleSmartRelinkChildren = useCallback(
        async (parentBinId: string | null) => {
            try {
                const res = await invoke<{
                    cancelled?: boolean
                    matchedCount?: number
                    totalChildren?: number
                    addedFiles?: number
                    appState?: AppState
                }>('bin:smartRelinkChildren', { parentBinId, syncAfter: true })
                if (res?.cancelled) return
                if (res?.appState) setAppState(res.appState)
                void runQuery(currentQuery)
                const matched = res?.matchedCount ?? 0
                const total = res?.totalChildren ?? 0
                const added = res?.addedFiles ?? 0
                if (matched > 0) {
                    toastSuccess(
                        `Đã Relink thông minh ${matched}/${total} thư mục con (+${added} file)`
                    )
                } else {
                    toastError(
                        'Không khớp được thư mục con nào',
                        `Đã quét ${total} Bin con nhưng không thấy tên thư mục trùng khớp bên trong thư mục vừa chọn.`
                    )
                }
            } catch (err) {
                toastError('Relink thông minh thất bại', String(err))
            }
        },
        [currentQuery, runQuery]
    )

    const openBinContextMenu = useCallback(
        (bin: BinNode, x: number, y: number) => {
            setContextMenu({
                x,
                y,
                items: [
                    {
                        id: 'new-subbin',
                        label: 'Tạo Bin con bên trong',
                        icon: <FolderPlus className="size-3.5 text-[#1ed760]" />,
                        onClick: async () => {
                            const r = await invoke<{ appState: AppState; createdId: string }>(
                                'bin:create',
                                { parentId: bin.id }
                            )
                            setAppState(r.appState)
                            setEditingBinId(r.createdId)
                        },
                    },
                    {
                        id: 'rename-bin',
                        label: 'Đổi tên Bin',
                        icon: <Pencil className="size-3.5" />,
                        onClick: () => setEditingBinId(bin.id),
                    },
                    {
                        id: 'relink-bin',
                        label:
                            bin.children.length > 0
                                ? `Relink thư mục (${bin.children.length} Bin con)...`
                                : 'Relink thư mục...',
                        icon: <FolderPlus className="size-3.5 text-[#1ed760]" />,
                        onClick: () => void handleSmartRelinkChildren(bin.id),
                    },
                    {
                        id: 'link-bin',
                        label: 'Cài đặt liên kết...',
                        icon: <Link2 className="size-3.5 text-[#a0a5ad]" />,
                        onClick: () => setBinLinkTarget(bin),
                    },
                    {
                        id: 'sync-bin',
                        label: 'Đồng bộ file mới ngay',
                        icon: <RefreshCw className="size-3.5 text-ink-3" />,
                        disabled: !bin.linkedPath,
                        onClick: async () => {
                            const r = await invoke<{
                                appState: AppState
                                addedFiles: number
                                removedFiles: number
                            }>('bin:sync', { id: bin.id })
                            setAppState(r.appState)
                            toastSuccess(`Đồng bộ xong (+${r.addedFiles}, -${r.removedFiles})`)
                            void runQuery(currentQuery)
                        },
                    },
                    {
                        id: 'import-into-bin',
                        label: 'Import thư mục vào Bin này...',
                        icon: <FolderOpen className="size-3.5" />,
                        dividerBefore: true,
                        onClick: async () => {
                            const r = await invoke<{
                                cancelled?: boolean
                                appState?: AppState
                                folderName?: string
                            }>('bin:importFolder', { parentId: bin.id })
                            if (!r.cancelled && r.appState) {
                                setAppState(r.appState)
                                toastSuccess(`Đã import ${r.folderName ?? ''}`)
                                void runQuery(currentQuery)
                            }
                        },
                    },
                    {
                        id: 'delete-bin',
                        label: 'Xóa Bin này',
                        icon: <Trash2 className="size-3.5" />,
                        danger: true,
                        dividerBefore: true,
                        onClick: async () => {
                            const r = await invoke<{ appState: AppState }>('bin:delete', {
                                ids: [bin.id],
                            })
                            setAppState(r.appState)
                            if (selectedBinId === bin.id) setSelectedBinId(null)
                            toastSuccess(`Đã xóa Bin "${bin.name}"`)
                            void runQuery({ ...currentQuery, folderId: selectedBinId === bin.id ? null : selectedBinId })
                        },
                    },
                ],
            })
        },
        [currentQuery, runQuery, selectedBinId]
    )

    const openItemContextMenu = useCallback(
        (item: MediaItem, x: number, y: number) => {
            if (!selectedPaths.has(item.filePath)) {
                setSelectedPaths(new Set([item.filePath]))
                setActiveItemPath(item.filePath)
            }
            const targetCount = selectedPaths.has(item.filePath) ? selectedPaths.size : 1

            setContextMenu({
                x,
                y,
                items: [
                    item.mediaType === 'audio'
                        ? {
                              id: 'play',
                              label: 'Phát / Tạm dừng',
                              icon: <Play className="size-3.5 text-[#1ed760]" />,
                              shortcut: 'Space',
                              onClick: () => void handleTogglePlayItem(item),
                          }
                        : {
                              id: 'preview',
                              label: 'Xem trước kích thước lớn',
                              icon: <Eye className="size-3.5 text-[#1ed760]" />,
                              onClick: () => setPreviewItem(item),
                          },
                    {
                        id: 'quick-tag',
                        label: 'Gắn Tag nhanh',
                        icon: <Tag className="size-3.5 text-ink-3" />,
                        shortcut: 'Ctrl+T',
                        onClick: () => setQuickTagOpen(true),
                    },
                    {
                        id: 'pick-bin',
                        label: targetCount > 1 ? `Cho ${targetCount} file vào Bin...` : 'Cho vào Bin...',
                        icon: <FolderInput className="size-3.5" />,
                        onClick: () => setPickBinModalOpen(true),
                    },
                    {
                        id: 'open-loc',
                        label: 'Mở vị trí file (Explorer)',
                        icon: <FolderOpen className="size-3.5" />,
                        dividerBefore: true,
                        onClick: () =>
                            void invoke('media:openLocation', { filePath: item.filePath }),
                    },
                    {
                        id: 'open-ext',
                        label: 'Mở bằng ứng dụng mặc định',
                        icon: <ExternalLink className="size-3.5" />,
                        onClick: () =>
                            void invoke('media:openExternal', { filePath: item.filePath }),
                    },
                    {
                        id: 'delete-items',
                        label:
                            selectedBinId
                                ? `Gỡ ${targetCount > 1 ? `${targetCount} mục ` : ''}khỏi Bin này`
                                : `Xóa ${targetCount > 1 ? `${targetCount} mục ` : ''}khỏi thư viện`,
                        icon: <Trash2 className="size-3.5" />,
                        shortcut: 'Del',
                        danger: true,
                        dividerBefore: true,
                        onClick: () => void handleDeleteSelected(),
                    },
                ],
            })
        },
        [selectedPaths, selectedBinId, handleTogglePlayItem, handleDeleteSelected]
    )

    const pageTitle = findBinName(appState.bins, selectedBinId) ?? 'Thư viện media'

    const clearExternalDropHover = () => {
        if (dragHoverTimerRef.current !== null) {
            window.clearTimeout(dragHoverTimerRef.current)
            dragHoverTimerRef.current = null
        }
        setExternalDropHover(false)
    }

    const handleWindowDragOver = (e: DragEvent<HTMLDivElement>) => {
        if (isDraggingOutRef.current) return
        if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            setExternalDropHover(true)
            if (dragHoverTimerRef.current !== null) {
                window.clearTimeout(dragHoverTimerRef.current)
            }
            dragHoverTimerRef.current = window.setTimeout(() => {
                dragHoverTimerRef.current = null
                setExternalDropHover(false)
            }, 250)
        }
    }

    const handleWindowDrop = (e: DragEvent<HTMLDivElement>) => {
        clearExternalDropHover()
        if (isDraggingOutRef.current) return
        if (e.dataTransfer.files?.length) {
            e.preventDefault()
            postExternalDrop(e.dataTransfer.files, selectedBinId)
        }
    }

    return (
        <div
            className="relative flex w-screen h-screen text-foreground overflow-hidden"
            onDragOver={handleWindowDragOver}
            onDragLeave={(e) => {
                if (
                    e.currentTarget === e.target ||
                    e.clientX <= 0 ||
                    e.clientY <= 0 ||
                    e.clientX >= window.innerWidth ||
                    e.clientY >= window.innerHeight
                ) {
                    clearExternalDropHover()
                }
            }}
            onDragEnd={clearExternalDropHover}
            onDrop={handleWindowDrop}
        >
            {sidebarOpen && (
                <Sidebar
                    appState={appState}
                    selectedBinId={selectedBinId}
                    includeSubfolders={includeSubfolders}
                    editingBinId={editingBinId}
                    setEditingBinId={setEditingBinId}
                    onSelectBin={(id) => {
                        setSelectedBinId(id)
                        setSelectedPaths(new Set())
                    }}
                    onToggleIncludeSubfolders={setIncludeSubfolders}
                    onToggleOpen={(id, isOpen) => {
                        void invoke('bin:toggleOpen', { id, isOpen })
                        setAppState((prev) => {
                            const patch = (nodes: BinNode[]): BinNode[] =>
                                nodes.map((n) =>
                                    n.id === id
                                        ? { ...n, isOpen }
                                        : { ...n, children: patch(n.children) }
                                )
                            return { ...prev, bins: patch(prev.bins) }
                        })
                    }}
                    onCreateBin={async () => {
                        const r = await invoke<{ appState: AppState; createdId: string }>(
                            'bin:create',
                            { parentId: selectedBinId }
                        )
                        setAppState(r.appState)
                        setEditingBinId(r.createdId)
                    }}
                    onImportFolder={async () => {
                        const r = await invoke<{
                            cancelled?: boolean
                            appState?: AppState
                            folderName?: string
                        }>('bin:importFolder', { parentId: selectedBinId })
                        if (!r.cancelled && r.appState) {
                            setAppState(r.appState)
                            toastSuccess(`Đã import thư mục ${r.folderName ?? ''}`)
                            void runQuery(currentQuery)
                        }
                    }}
                    onImportFiles={async () => {
                        const r = await invoke<{
                            cancelled?: boolean
                            appState?: AppState
                            addedCount?: number
                        }>('bin:importFiles', { targetFolderId: selectedBinId })
                        if (!r.cancelled && r.appState) {
                            setAppState(r.appState)
                            toastSuccess(`Đã thêm ${r.addedCount ?? 0} file vào thư viện`)
                            void runQuery(currentQuery)
                        }
                    }}
                    onRenameBin={async (id, name) => {
                        const r = await invoke<{ appState: AppState }>('bin:rename', { id, name })
                        setAppState(r.appState)
                    }}
                    onMoveBinToRoot={async (id) => {
                        const r = await invoke<{ appState: AppState }>('bin:move', {
                            id,
                            newParentId: null,
                        })
                        setAppState(r.appState)
                    }}
                    onReorderBin={async (draggedId, targetId, position: BinDropPosition) => {
                        const r = await invoke<{ appState: AppState }>('bin:reorder', {
                            draggedId,
                            targetId,
                            position,
                        })
                        setAppState(r.appState)
                    }}
                    onSyncBin={async (id) => {
                        const r = await invoke<{
                            appState: AppState
                            addedFiles: number
                            removedFiles: number
                        }>('bin:sync', { id })
                        setAppState(r.appState)
                        toastSuccess(`Đồng bộ xong (+${r.addedFiles}, -${r.removedFiles})`)
                        void runQuery(currentQuery)
                    }}
                    onOpenBinLink={(bin) => setBinLinkTarget(bin)}
                    onBinContextMenu={openBinContextMenu}
                    onOpenTagsModal={() => setTagsModalOpen(true)}
                    onOpenCacheModal={() => setCacheModalOpen(true)}
                    onOpenUpdateModal={() => setUpdateModalOpen(true)}
                    onOpenShortcutsModal={() => setShortcutsModalOpen(true)}
                    onQuickInstallUpdate={async () => {
                        toastSuccess('Đang tải và áp dụng bản cập nhật...')
                        const res = await invoke<{ success: boolean; message: string }>('update:apply')
                        if (!res.success) toastError('Cập nhật thất bại', res.message)
                    }}
                    onOpenRelinkModal={() => setRelinkModalOpen(true)}
                />
            )}

            {/* Right Main Content Column */}
            <div className="flex flex-col flex-1 min-w-0 h-full overflow-hidden">
                <HeaderBar
                    title={pageTitle}
                    breadcrumb={queryResult.breadcrumb}
                    search={search}
                    searchInputRef={searchInputRef}
                    sidebarOpen={sidebarOpen}
                    alwaysOnTop={appState.alwaysOnTop}
                    quickTagOpen={quickTagOpen}
                    rescanning={rescanning}
                    uiScaleMode={appState.uiScaleMode ?? 'auto'}
                    effectiveZoomFactor={appState.effectiveZoomFactor ?? 1}
                    displayLabel={appState.displayLabel ?? ''}
                    displayDpiPercent={appState.displayDpiPercent ?? 100}
                    onSearchChange={setSearch}
                    onToggleSidebar={() => setSidebarOpen((v) => !v)}
                    onTogglePin={async () => {
                        const res = await invoke<{ alwaysOnTop: boolean }>('app:setAlwaysOnTop', {
                            value: !appState.alwaysOnTop,
                        })
                        setAppState((prev) => ({ ...prev, alwaysOnTop: res.alwaysOnTop }))
                    }}
                    onRescan={async () => {
                        setRescanning(true)
                        try {
                            const res = await invoke<{ appState: AppState; queryResult: QueryResult }>(
                                'app:rescan',
                                { query: currentQuery }
                            )
                            setAppState(res.appState)
                            setQueryResult(res.queryResult)
                            toastSuccess('Đã quét lại thư viện')
                        } finally {
                            setRescanning(false)
                        }
                    }}
                    onToggleQuickTag={() => setQuickTagOpen((v) => !v)}
                    onOpenDownloader={() => setDownloaderModalOpen(true)}
                    onSelectBreadcrumb={(id) => setSelectedBinId(id)}
                    onSetDisplayScale={(mode, z) => void handleSetDisplayScale(mode, z)}
                />

                {/* Floating Media Panel */}
                <Panel className="flex flex-col flex-1 min-h-0 mx-6 overflow-hidden">
                    <TagStrip
                        allTags={appState.allTags}
                        selectedTags={selectedTags}
                        untaggedOnly={untaggedOnly}
                        untaggedCount={queryResult.untaggedCount}
                        tagLogicAnd={tagLogicAnd}
                        onToggleAll={() => {
                            setSelectedTags([])
                            setUntaggedOnly(false)
                        }}
                        onToggleUntagged={() => {
                            setSelectedTags([])
                            setUntaggedOnly((v) => !v)
                        }}
                        onToggleTag={(tag) => {
                            setUntaggedOnly(false)
                            setSelectedTags((prev) =>
                                prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                            )
                        }}
                        onToggleLogic={() => setTagLogicAnd((v) => !v)}
                    />

                    <MediaToolbar
                        filteredCount={queryResult.filteredCount}
                        subfolderCount={queryResult.subfolders.length}
                        selectedCount={selectedPaths.size}
                        allSelected={
                            queryResult.items.length > 0 &&
                            selectedPaths.size >= queryResult.items.length
                        }
                        autoPreview={appState.autoPreview}
                        mediaType={mediaType}
                        isThumbnailMode={isThumbnailMode}
                        thumbSize={thumbSize}
                        pianoOpen={pianoOpen}
                        activeKeyLabel={formatSelectedKeyPill(keyRoot, keyMode)}
                        onTogglePiano={() => setPianoOpen((v) => !v)}
                        onToggleAutoPreview={async (val) => {
                            setAppState((prev) => ({ ...prev, autoPreview: val }))
                            await invoke('app:setAutoPreview', { value: val })
                        }}
                        onToggleSelectAll={handleToggleSelectAll}
                        onRefreshView={() => void handleRefreshView()}
                        onAddSelectionToBin={() => setPickBinModalOpen(true)}
                        onDeleteSelection={() => void handleDeleteSelected()}
                        onChangeMediaType={(t) => {
                            setMediaType(t)
                            if (t === 'video' || t === 'image' || t === 'design') {
                                setIsThumbnailMode(true)
                            }
                        }}
                        onChangeThumbSize={setThumbSize}
                        onChangeViewMode={setIsThumbnailMode}
                    />

                    {pianoOpen && (
                        <PianoKeyFilter
                            keyRoot={keyRoot}
                            keyMode={keyMode}
                            includeRelativeKey={includeRelativeKey}
                            keyCounts={queryResult.keyCounts ?? []}
                            detectedKeyCount={queryResult.detectedKeyCount ?? 0}
                            unanalyzedLocalAudioCount={queryResult.unanalyzedLocalAudioCount ?? 0}
                            scanProgress={keyScanProgress}
                            onChangeKeyRoot={(r) => {
                                setKeyRoot(r)
                                if (r !== null && mediaType !== 'all' && mediaType !== 'audio') {
                                    setMediaType('audio')
                                }
                            }}
                            onChangeKeyMode={(m) => {
                                setKeyMode(m)
                                if (m !== 'all' && mediaType !== 'all' && mediaType !== 'audio') {
                                    setMediaType('audio')
                                }
                            }}
                            onToggleRelativeKey={() => setIncludeRelativeKey((v) => !v)}
                            onReset={() => {
                                setKeyRoot(null)
                                setKeyMode('all')
                            }}
                            onStartAnalyze={() => {
                                void invoke('keys:analyzeScope', {
                                    folderId: selectedBinId,
                                    includeSubfolders,
                                })
                            }}
                            onCancelAnalyze={() => {
                                void invoke('keys:cancelAnalyze')
                            }}
                            onClose={() => setPianoOpen(false)}
                        />
                    )}

                    {isThumbnailMode && queryResult.items.length > 0 ? (
                        <div className="flex flex-col flex-1 min-h-0">
                            {queryResult.subfolders.length > 0 && (
                                <div className="shrink-0 flex flex-wrap items-center gap-1.5 px-4 py-2.5 border-b border-white/[0.06] max-h-28 overflow-y-auto show-scrollbar">
                                    {queryResult.subfolders.map((sf) => (
                                        <button
                                            key={sf.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedBinId(sf.id)
                                                setSelectedPaths(new Set())
                                            }}
                                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-white/[0.04] hover:bg-white/[0.08] ring-1 ring-inset ring-white/[0.06] text-xs font-medium text-ink-2 hover:text-ink transition-colors cursor-pointer"
                                        >
                                            <FolderOpen className="size-4 text-ink-3 shrink-0" />
                                            <span className="truncate max-w-[180px]">{sf.name}</span>
                                            <span className="text-xs font-mono text-ink-3 tabular-nums">
                                                {sf.totalCount}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            <ThumbnailGrid
                                items={queryResult.items}
                                thumbSize={thumbSize}
                                selectedPaths={selectedPaths}
                                activeFilePath={activeItemPath}
                                onItemClick={handleItemClick}
                                onItemDoubleClick={handleItemDoubleClick}
                                onRequestThumb={(fp) => void invoke('media:requestThumb', { filePath: fp })}
                                onRequestStrip={(fp) => void invoke('media:requestStrip', { filePath: fp })}
                                onStartDrag={(it) => handleStartDrag(it)}
                                onItemContextMenu={openItemContextMenu}
                            />
                        </div>
                    ) : (
                        <MediaList
                            items={queryResult.items}
                            subfolders={queryResult.subfolders}
                            selectedPaths={selectedPaths}
                            activeFilePath={activeItemPath}
                            isPlaying={playerState.isPlaying}
                            sortBy={sortBy}
                            sortDesc={sortDesc}
                            onSort={(field) => {
                                if (sortBy === field) setSortDesc((d) => !d)
                                else {
                                    setSortBy(field)
                                    setSortDesc(false)
                                }
                            }}
                            onSelectSubfolder={(id) => {
                                setSelectedBinId(id)
                                setSelectedPaths(new Set())
                            }}
                            onItemClick={handleItemClick}
                            onItemDoubleClick={handleItemDoubleClick}
                            onTogglePlayItem={(it) => void handleTogglePlayItem(it)}
                            onStartDrag={(it) => handleStartDrag(it)}
                            onItemContextMenu={openItemContextMenu}
                        />
                    )}
                </Panel>

                <PlayerDock
                    selectedItem={activeItem}
                    playerState={playerState}
                    volume={appState.volume}
                    isMuted={appState.isMuted}
                    isLooping={appState.isLooping}
                    onTogglePlay={() => void handleTogglePlayerPlay()}
                    onToggleLoop={() => void handleToggleLoop()}
                    onToggleMute={async () => {
                        const next = !appState.isMuted
                        setAppState((prev) => ({ ...prev, isMuted: next }))
                        await invoke('player:setMuted', { muted: next })
                    }}
                    onChangeVolume={async (vol) => {
                        setAppState((prev) => ({ ...prev, volume: vol, isMuted: vol === 0 }))
                        await invoke('player:setVolume', { volume: vol })
                    }}
                    onSeek={(sec) => {
                        setPlayerState((prev) => ({ ...prev, currentTime: sec }))
                        void invoke('player:seek', { seconds: sec })
                    }}
                    onSelectionChange={(inSec, outSec) => {
                        setPlayerState((prev) => ({ ...prev, inSec, outSec }))
                        void invoke('player:setSelection', { inSec, outSec })
                    }}
                    onDragOut={() => handleStartDrag()}
                />
            </div>

            {/* Right Quick Tag Drawer */}
            {quickTagOpen && (
                <QuickTagDrawer
                    selectedItems={selectedItems}
                    allTags={appState.allTags}
                    onAssignTag={handleAssignTag}
                    onClose={() => setQuickTagOpen(false)}
                />
            )}

            {/* Phase 2 HeroUI Modals */}
            <TagManagerModal
                isOpen={tagsModalOpen}
                onClose={() => setTagsModalOpen(false)}
                allTags={appState.allTags}
                onCreateTag={async (name) => {
                    const r = await invoke<{ appState: AppState }>('tags:create', { name })
                    setAppState(r.appState)
                    toastSuccess(`Đã thêm tag "${name}"`)
                }}
                onRenameTag={async (oldName, newName) => {
                    const r = await invoke<{ appState: AppState }>('tags:rename', {
                        oldName,
                        newName,
                    })
                    setAppState(r.appState)
                    toastSuccess(`Đã đổi tên tag "${oldName}" → "${newName}"`)
                    void runQuery(currentQuery)
                }}
                onDeleteTag={async (name) => {
                    const r = await invoke<{ appState: AppState }>('tags:delete', { name })
                    setAppState(r.appState)
                    setSelectedTags((prev) => prev.filter((t) => t !== name))
                    toastSuccess(`Đã xóa tag "${name}"`)
                    void runQuery(currentQuery)
                }}
                onLibraryReloaded={(nextState) => {
                    setAppState(nextState)
                    void runQuery(currentQuery)
                }}
            />

            <CacheManagerModal
                isOpen={cacheModalOpen}
                onClose={() => setCacheModalOpen(false)}
                onAppStateUpdated={(next) => setAppState(next)}
            />

            <UpdateModal
                isOpen={updateModalOpen}
                onClose={() => setUpdateModalOpen(false)}
                currentVersion={appState.version}
                onUpdateStatus={(hasUpdate, latestVersion) =>
                    setAppState((prev) => ({
                        ...prev,
                        hasUpdateAvailable: hasUpdate,
                        latestVersion,
                    }))
                }
            />

            <PickBinModal
                isOpen={pickBinModalOpen}
                onClose={() => setPickBinModalOpen(false)}
                bins={appState.bins}
                selectedCount={selectedItems.length}
                onPickBin={async (binId, binName) => {
                    const paths = selectedItems.map((i) => i.filePath)
                    if (paths.length === 0) return
                    const r = await invoke<{ appState: AppState; addedCount: number }>(
                        'bin:addFiles',
                        { folderId: binId, filePaths: paths }
                    )
                    setAppState(r.appState)
                    toastSuccess(`Đã thêm ${paths.length} file vào Bin "${binName}"`)
                }}
            />

            <BinLinkModal
                bin={binLinkTarget}
                onClose={() => setBinLinkTarget(null)}
                onSave={async (id, name, linkedPath, autoSync) => {
                    const r = await invoke<{ appState: AppState }>('bin:updateLink', {
                        id,
                        name,
                        linkedPath,
                        autoSync,
                    })
                    setAppState(r.appState)
                    toastSuccess('Đã lưu cài đặt liên kết Bin')
                }}
                onUnlink={async (id) => {
                    const r = await invoke<{ appState: AppState }>('bin:unlink', {
                        id,
                        includeDescendants: false,
                    })
                    setAppState(r.appState)
                    toastSuccess('Đã hủy liên kết Bin (giữ nguyên link các Bin con)')
                }}
                onSyncNow={async (id) => {
                    const r = await invoke<{
                        appState: AppState
                        addedFiles: number
                        removedFiles: number
                    }>('bin:sync', { id })
                    setAppState(r.appState)
                    toastSuccess(`Đồng bộ xong (+${r.addedFiles}, -${r.removedFiles})`)
                    void runQuery(currentQuery)
                }}
            />

            <RelinkBinsModal
                isOpen={relinkModalOpen}
                onClose={() => setRelinkModalOpen(false)}
                bins={appState.bins}
                onUnlink={async (id) => {
                    const r = await invoke<{ appState: AppState }>('bin:unlink', {
                        id,
                        includeDescendants: false,
                    })
                    setAppState(r.appState)
                    toastSuccess('Đã hủy liên kết Bin (giữ nguyên link các Bin con)')
                }}
                onApplied={(nextState) => {
                    setAppState(nextState)
                    void runQuery(currentQuery)
                }}
            />

            <ShortcutsModal
                isOpen={shortcutsModalOpen}
                onClose={() => setShortcutsModalOpen(false)}
            />

            <DownloaderModal
                isOpen={downloaderModalOpen}
                onClose={() => setDownloaderModalOpen(false)}
                activeBinId={selectedBinId}
                activeBinName={findBinName(appState.bins, selectedBinId)}
                onImported={() => {
                    void invoke<{ appState: AppState; queryResult: QueryResult }>(
                        'app:refreshView',
                        { query: currentQuery }
                    )
                        .then((r) => {
                            if (r?.appState) setAppState(r.appState)
                            if (r?.queryResult) setQueryResult(r.queryResult)
                        })
                        .catch(() => {})
                }}
            />

            <MediaPreviewModal
                item={previewItem}
                onClose={() => setPreviewItem(null)}
                onStartDrag={(it) => handleStartDrag(it)}
            />

            {/* Floating Context Menu */}
            {contextMenu && (
                <ContextMenu
                    x={contextMenu.x}
                    y={contextMenu.y}
                    items={contextMenu.items}
                    onClose={() => setContextMenu(null)}
                />
            )}

            {/* External Explorer Drop Overlay */}
            {externalDropHover && (
                <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs">
                    <Panel className="flex flex-col items-center gap-3 px-10 py-8">
                        <IconTile icon={FolderPlusIcon} tone="green" size="xl" />
                        <div className="text-xl font-medium text-ink">Th? th? m?c ho?c t?p v?o ?? nh?p</div>
                        <div className="text-sm text-ink-2">
                            T? ??ng gi? c?u tr?c th? m?c con v? b?t Auto-Sync
                        </div>
                    </Panel>
                </div>
            )}
        </div>
    )
}
