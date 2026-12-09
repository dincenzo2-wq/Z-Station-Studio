import { Button, cn, Switch, Tooltip } from '@heroui/react'
import {
    AngleDownSmall as AngleDownSmallIcon,
    AngleRightSmall as AngleRightSmallIcon,
    ArrowsRotate as ArrowsRotateIcon,
    DownloadBracket as DownloadBracketIcon,
    FileSimplePlus as FileSimplePlusIcon,
    Folder as FolderIcon,
    FolderPlus as FolderPlusIcon,
    Gear as GearIcon,
    HardDrive as HardDriveIcon,
    LayerGroup as LayerGroupIcon,
    LinkSimple as LinkSimpleIcon,
    TagSimple as TagSimpleIcon,
} from '@zappicon/react'
import { AlertTriangle, Keyboard as KeyboardIcon } from 'lucide-react'
import { type DragEvent, useEffect, useMemo, useRef, useState } from 'react'
import appIconUrl from '../assets/app-icon.png'
import { postExternalDrop } from '../lib/bridge'
import type { AppState, BinDropPosition, BinNode } from '../lib/types'
import { IconTile } from './look/IconTile'
import { StatusDot } from './look/Status'
import { TIP } from './look/tip'

function countLinkIssues(nodes: BinNode[]): { broken: number; unlinked: number } {
    let broken = 0
    let unlinked = 0
    const walk = (list: BinNode[]) => {
        for (const n of list) {
            if (n.linkedPath) {
                if (n.isLinkValid === false) broken++
            } else {
                unlinked++
            }
            if (n.children?.length) walk(n.children)
        }
    }
    walk(nodes)
    return { broken, unlinked }
}

function isDescendant(nodes: BinNode[], parentId: string, candidateChildId: string): boolean {
    const findNode = (list: BinNode[], id: string): BinNode | null => {
        for (const n of list) {
            if (n.id === id) return n
            const sub = findNode(n.children, id)
            if (sub) return sub
        }
        return null
    }
    const parent = findNode(nodes, parentId)
    if (!parent) return false
    const walk = (n: BinNode): boolean => {
        if (n.id === candidateChildId) return true
        return n.children.some(walk)
    }
    return walk(parent)
}

function BinTreeRow({
    node,
    depth,
    selectedBinId,
    includeSubfolders,
    allBins,
    editingBinId,
    setEditingBinId,
    draggedBinId,
    setDraggedBinId,
    onSelectBin,
    onToggleOpen,
    onRenameBin,
    onReorderBin,
    onSyncBin,
    onOpenBinLink,
    onExternalDrop,
    onBinContextMenu,
}: {
    node: BinNode
    depth: number
    selectedBinId: string | null
    includeSubfolders: boolean
    allBins: BinNode[]
    editingBinId: string | null
    setEditingBinId: (id: string | null) => void
    draggedBinId: string | null
    setDraggedBinId: (id: string | null) => void
    onSelectBin: (id: string) => void
    onToggleOpen: (id: string, isOpen: boolean) => void
    onRenameBin: (id: string, name: string) => void
    onReorderBin: (draggedId: string, targetId: string, position: BinDropPosition) => void
    onSyncBin: (id: string) => void
    onOpenBinLink: (bin: BinNode) => void
    onExternalDrop: (files: FileList, targetBinId: string | null) => void
    onBinContextMenu: (bin: BinNode, x: number, y: number) => void
}) {
    const [dropPos, setDropPos] = useState<BinDropPosition | null>(null)
    const [draftName, setDraftName] = useState(node.name)
    const inputRef = useRef<HTMLInputElement>(null)
    const isEditing = editingBinId === node.id
    const active = selectedBinId === node.id
    const count = includeSubfolders || node.directCount === 0 ? node.totalCount : node.directCount

    useEffect(() => {
        if (isEditing) {
            setDraftName(node.name)
            requestAnimationFrame(() => {
                inputRef.current?.focus()
                inputRef.current?.select()
            })
        }
    }, [isEditing, node.name])

    const commitRename = () => {
        const trimmed = draftName.trim()
        setEditingBinId(null)
        if (trimmed && trimmed !== node.name) {
            onRenameBin(node.id, trimmed)
        }
    }

    const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
        const hasFiles = e.dataTransfer.types.includes('Files')
        const isBinDrag = draggedBinId !== null
        if (!hasFiles && !isBinDrag) return

        if (isBinDrag) {
            if (draggedBinId === node.id || isDescendant(allBins, draggedBinId, node.id)) {
                return
            }
            e.preventDefault()
            e.stopPropagation()
            const rect = e.currentTarget.getBoundingClientRect()
            const ratio = (e.clientY - rect.top) / Math.max(1, rect.height)
            if (ratio < 0.25) setDropPos('before')
            else if (ratio > 0.75) setDropPos('after')
            else setDropPos('inside')
            return
        }

        if (hasFiles) {
            e.preventDefault()
            e.stopPropagation()
            setDropPos('inside')
        }
    }

    const handleDrop = (e: DragEvent<HTMLDivElement>) => {
        const pos = dropPos ?? 'inside'
        setDropPos(null)

        if (draggedBinId) {
            e.preventDefault()
            e.stopPropagation()
            const sourceId = draggedBinId
            setDraggedBinId(null)
            if (sourceId !== node.id && !isDescendant(allBins, sourceId, node.id)) {
                onReorderBin(sourceId, node.id, pos)
            }
            return
        }

        if (e.dataTransfer.files?.length) {
            e.preventDefault()
            e.stopPropagation()
            onExternalDrop(e.dataTransfer.files, node.id)
        }
    }

    return (
        <div>
            <div
                draggable={!isEditing}
                onDragStart={(e) => {
                    e.stopPropagation()
                    setDraggedBinId(node.id)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/zstation-bin', node.id)
                }}
                onDragEnd={() => {
                    setDraggedBinId(null)
                    setDropPos(null)
                }}
                onDragOver={handleDragOver}
                onDragLeave={() => setDropPos(null)}
                onDrop={handleDrop}
                onClick={() => onSelectBin(node.id)}
                onContextMenu={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    onBinContextMenu(node, e.clientX, e.clientY)
                }}
                onDoubleClick={(e) => {
                    e.stopPropagation()
                    setEditingBinId(node.id)
                }}
                style={{ paddingLeft: `${8 + depth * 14}px` }}
                className={cn(
                    'group relative flex items-center gap-1.5 pr-2 py-1.5 rounded-xl text-small font-medium transition-colors cursor-pointer',
                    active
                        ? 'bg-[#1f1f1f] text-white font-semibold'
                        : 'text-[#b3b3b3] hover:text-white hover:bg-[#1a1a1a]',
                    dropPos === 'inside' && 'ring-2 ring-[#1ed760]/80 bg-[#1ed760]/10'
                )}
            >
                {dropPos === 'before' && (
                    <span className="pointer-events-none absolute inset-x-1 top-0 h-0.5 rounded-full bg-[#1ed760] shadow-[0_0_8px_#1ed760]" />
                )}
                {dropPos === 'after' && (
                    <span className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-[#1ed760] shadow-[0_0_8px_#1ed760]" />
                )}

                <button
                    type="button"
                    aria-label={node.isOpen ? 'Thu gọn' : 'Mở rộng'}
                    onClick={(e) => {
                        e.stopPropagation()
                        if (node.children.length > 0) onToggleOpen(node.id, !node.isOpen)
                    }}
                    className={cn(
                        'grid place-items-center size-4 shrink-0 rounded text-[#b3b3b3] hover:text-white',
                        node.children.length === 0 && 'opacity-0 pointer-events-none'
                    )}
                >
                    {node.isOpen ? (
                        <AngleDownSmallIcon className="size-3.5" />
                    ) : (
                        <AngleRightSmallIcon className="size-3.5" />
                    )}
                </button>

                <FolderIcon
                    className={cn(
                        'size-4 shrink-0',
                        active ? 'text-[#1ed760]' : 'text-[#b3b3b3]'
                    )}
                />

                {isEditing ? (
                    <input
                        ref={inputRef}
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename()
                            else if (e.key === 'Escape') setEditingBinId(null)
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-black/60 border border-[#1ed760]/70 text-white outline-none"
                    />
                ) : (
                    <span className="flex-1 min-w-0 truncate">{node.name}</span>
                )}

                {!isEditing && (
                    <span
                        className={cn(
                            'flex items-center gap-0.5 shrink-0 transition-opacity',
                            node.linkedPath
                                ? 'opacity-80 group-hover:opacity-100'
                                : 'opacity-0 group-hover:opacity-75 hover:!opacity-100'
                        )}
                    >
                        <Tooltip
                            {...TIP}
                            content={
                                node.linkedPath
                                    ? node.isLinkValid === false
                                        ? `⚠ Không tìm thấy thư mục: ${node.linkedPath} (Bấm để Relink)`
                                        : `Đã liên kết: ${node.linkedPath} (Bấm để chỉnh sửa)`
                                    : 'Chưa liên kết thư mục ổ đĩa (Bấm để liên kết)'
                            }
                        >
                            <button
                                type="button"
                                draggable={false}
                                onPointerDown={(e) => e.stopPropagation()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    onOpenBinLink(node)
                                }}
                                aria-label="Cài đặt liên kết thư mục"
                                className={cn(
                                    'p-1 rounded-md hover:bg-white/15 transition-colors cursor-pointer',
                                    node.linkedPath
                                        ? node.isLinkValid === false
                                            ? 'text-[#ffa42b]'
                                            : 'text-[#1ed760]'
                                        : 'text-[#b3b3b3] hover:text-[#1ed760]'
                                )}
                            >
                                {node.linkedPath && node.isLinkValid === false ? (
                                    <AlertTriangle className="size-3.5" />
                                ) : (
                                    <LinkSimpleIcon className="size-3.5" />
                                )}
                            </button>
                        </Tooltip>
                        {node.linkedPath && (
                            <Tooltip {...TIP} content="Đồng bộ file mới từ ổ đĩa ngay">
                                <button
                                    type="button"
                                    draggable={false}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                        e.stopPropagation()
                                        onSyncBin(node.id)
                                    }}
                                    aria-label="Đồng bộ Bin ngay"
                                    className="p-1 rounded-md hover:bg-white/15 text-[#1ed760] transition-colors cursor-pointer"
                                >
                                    <ArrowsRotateIcon className="size-3.5" />
                                </button>
                            </Tooltip>
                        )}
                    </span>
                )}

                <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-default-200/70 dark:bg-white/[0.08] text-[#cbcbcb] tabular-nums shrink-0">
                    {count}
                </span>
            </div>

            {node.isOpen && node.children.length > 0 && (
                <div className="flex flex-col gap-0.5 mt-0.5">
                    {node.children.map((child) => (
                        <BinTreeRow
                            key={child.id}
                            node={child}
                            depth={depth + 1}
                            selectedBinId={selectedBinId}
                            includeSubfolders={includeSubfolders}
                            allBins={allBins}
                            editingBinId={editingBinId}
                            setEditingBinId={setEditingBinId}
                            draggedBinId={draggedBinId}
                            setDraggedBinId={setDraggedBinId}
                            onSelectBin={onSelectBin}
                            onToggleOpen={onToggleOpen}
                            onRenameBin={onRenameBin}
                            onReorderBin={onReorderBin}
                            onSyncBin={onSyncBin}
                            onOpenBinLink={onOpenBinLink}
                            onExternalDrop={onExternalDrop}
                            onBinContextMenu={onBinContextMenu}
                        />
                    ))}
                </div>
            )}
        </div>
    )
}

export function Sidebar({
    appState,
    selectedBinId,
    includeSubfolders,
    editingBinId,
    setEditingBinId,
    onSelectBin,
    onToggleIncludeSubfolders,
    onToggleOpen,
    onCreateBin,
    onImportFolder,
    onImportFiles,
    onRenameBin,
    onMoveBinToRoot,
    onReorderBin,
    onSyncBin,
    onOpenBinLink,
    onBinContextMenu,
    onOpenTagsModal,
    onOpenCacheModal,
    onOpenUpdateModal,
    onOpenShortcutsModal,
    onQuickInstallUpdate,
    onOpenRelinkModal,
}: {
    appState: AppState
    selectedBinId: string | null
    includeSubfolders: boolean
    editingBinId: string | null
    setEditingBinId: (id: string | null) => void
    onSelectBin: (id: string | null) => void
    onToggleIncludeSubfolders: (val: boolean) => void
    onToggleOpen: (id: string, isOpen: boolean) => void
    onCreateBin: () => void
    onImportFolder: () => void
    onImportFiles: () => void
    onRenameBin: (id: string, name: string) => void
    onMoveBinToRoot: (id: string) => void
    onReorderBin: (draggedId: string, targetId: string, position: BinDropPosition) => void
    onSyncBin: (id: string) => void
    onOpenBinLink: (bin: BinNode) => void
    onBinContextMenu: (bin: BinNode, x: number, y: number) => void
    onOpenTagsModal: () => void
    onOpenCacheModal: () => void
    onOpenUpdateModal: () => void
    onOpenShortcutsModal: () => void
    onQuickInstallUpdate: () => void
    onOpenRelinkModal: () => void
}) {
    const [draggedBinId, setDraggedBinId] = useState<string | null>(null)
    const [rootDropActive, setRootDropActive] = useState(false)
    const linkIssues = useMemo(() => countLinkIssues(appState.bins), [appState.bins])

    const handleExternalDrop = (files: FileList, targetBinId: string | null) => {
        postExternalDrop(files, targetBinId)
    }

    return (
        <aside className="flex flex-col w-64 shrink-0 h-full border-r border-white/[0.06] bg-[#121212] px-3 py-4 justify-between">
            {/* Top + Scrollable Tree */}
            <div className="flex flex-col flex-1 min-h-0 gap-4">
                {/* Brand Block */}
                <div className="flex items-center gap-3 px-2 shrink-0">
                    <img
                        src={appIconUrl}
                        alt="Z-Station Studio"
                        className="size-10 rounded-xl shadow-[0_2px_10px_rgba(0,0,0,0.5)] shrink-0 object-cover"
                    />
                    <div className="min-w-0">
                        <div className="text-sm font-bold tracking-tight truncate text-white">
                            Z-Station Studio
                        </div>
                        <div className="text-xs text-[#b3b3b3] truncate">
                            Audio &amp; Media Pool
                        </div>
                    </div>
                </div>

                {/* Bin Action Buttons + Include Subfolders Switch */}
                <div className="flex flex-col gap-2 px-1 shrink-0">
                    <div className="grid grid-cols-3 gap-1.5">
                        <Tooltip {...TIP} content="Tạo thư mục Bin mới (Ctrl+N)">
                            <Button
                                size="sm"
                                radius="full"
                                variant="flat"
                                className="h-8 min-w-0 px-2 text-xs font-medium bg-[#1f1f1f] hover:bg-[#282828] text-white"
                                startContent={<FolderPlusIcon className="size-3.5 text-[#1ed760] shrink-0" />}
                                onPress={onCreateBin}
                            >
                                Bin
                            </Button>
                        </Tooltip>
                        <Tooltip {...TIP} content="Import một thư mục từ ổ đĩa thành Bin">
                            <Button
                                size="sm"
                                radius="full"
                                variant="flat"
                                className="h-8 min-w-0 px-2 text-xs font-medium bg-[#1f1f1f] hover:bg-[#282828] text-white"
                                startContent={<FolderIcon className="size-3.5 text-[#1ed760] shrink-0" />}
                                onPress={onImportFolder}
                            >
                                Thư mục
                            </Button>
                        </Tooltip>
                        <Tooltip {...TIP} content="Import các file âm thanh/media lẻ">
                            <Button
                                size="sm"
                                radius="full"
                                variant="flat"
                                className="h-8 min-w-0 px-2 text-xs font-medium bg-[#1f1f1f] hover:bg-[#282828] text-white"
                                startContent={<FileSimplePlusIcon className="size-3.5 text-[#1ed760] shrink-0" />}
                                onPress={onImportFiles}
                            >
                                File
                            </Button>
                        </Tooltip>
                    </div>

                    <div className="flex items-center justify-between px-1.5 pt-0.5">
                        <span className="text-xs text-[#b3b3b3]">Gồm thư mục con</span>
                        <Switch
                            size="sm"
                            color="success"
                            isSelected={includeSubfolders}
                            onValueChange={onToggleIncludeSubfolders}
                            aria-label="Bao gồm cả thư mục con"
                        />
                    </div>
                </div>

                {/* Navigation: Root Library + Recursive Bins */}
                <nav
                    className="flex flex-col flex-1 min-h-0 gap-1 overflow-y-auto show-scrollbar pr-0.5"
                    aria-label="Cây thư mục & Bin"
                >
                    <button
                        type="button"
                        onClick={() => onSelectBin(null)}
                        onDragOver={(e) => {
                            if (draggedBinId || e.dataTransfer.types.includes('Files')) {
                                e.preventDefault()
                                setRootDropActive(true)
                            }
                        }}
                        onDragLeave={() => setRootDropActive(false)}
                        onDrop={(e) => {
                            setRootDropActive(false)
                            if (draggedBinId) {
                                e.preventDefault()
                                const id = draggedBinId
                                setDraggedBinId(null)
                                onMoveBinToRoot(id)
                            } else if (e.dataTransfer.files?.length) {
                                e.preventDefault()
                                handleExternalDrop(e.dataTransfer.files, null)
                            }
                        }}
                        className={cn(
                            'flex items-center justify-between w-full px-2.5 py-2 rounded-xl text-small font-semibold transition-colors cursor-pointer text-left shrink-0',
                            selectedBinId === null
                                ? 'bg-[#1f1f1f] text-white'
                                : 'text-[#b3b3b3] hover:text-white hover:bg-[#1a1a1a]',
                            rootDropActive && 'ring-2 ring-[#1ed760] bg-[#1ed760]/10'
                        )}
                    >
                        <span className="flex items-center gap-2.5 min-w-0">
                            <IconTile
                                icon={LayerGroupIcon}
                                tone={selectedBinId === null ? 'green' : 'graphite'}
                                size="sm"
                            />
                            <span className="truncate">Thư viện gốc</span>
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-white/[0.08] text-[#b3b3b3] tabular-nums">
                            {appState.totalFiles}
                        </span>
                    </button>

                    <div className="px-2 pt-2 pb-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#b3b3b3]">
                            Thư mục &amp; Bin
                        </span>
                        {(linkIssues.broken > 0 || linkIssues.unlinked > 0) && (
                            <button
                                type="button"
                                onClick={onOpenRelinkModal}
                                title="Kiểm tra & Relink thư mục lỗi / chưa liên kết"
                                className={cn(
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold transition-colors cursor-pointer',
                                    linkIssues.broken > 0
                                        ? 'bg-[#ffa42b]/20 text-[#ffa42b] border border-[#ffa42b]/40 hover:bg-[#ffa42b]/30'
                                        : 'bg-white/[0.08] text-[#cbcbcb] hover:bg-white/[0.15] hover:text-white'
                                )}
                            >
                                {linkIssues.broken > 0 ? (
                                    <>
                                        <AlertTriangle className="size-3 shrink-0" />
                                        <span>{linkIssues.broken} lỗi link</span>
                                    </>
                                ) : (
                                    <span>{linkIssues.unlinked} chưa link</span>
                                )}
                            </button>
                        )}
                    </div>

                    <div className="flex flex-col gap-0.5">
                        {appState.bins.map((bin) => (
                            <BinTreeRow
                                key={bin.id}
                                node={bin}
                                depth={0}
                                selectedBinId={selectedBinId}
                                includeSubfolders={includeSubfolders}
                                allBins={appState.bins}
                                editingBinId={editingBinId}
                                setEditingBinId={setEditingBinId}
                                draggedBinId={draggedBinId}
                                setDraggedBinId={setDraggedBinId}
                                onSelectBin={(id) => onSelectBin(id)}
                                onToggleOpen={onToggleOpen}
                                onRenameBin={onRenameBin}
                                onReorderBin={onReorderBin}
                                onSyncBin={onSyncBin}
                                onOpenBinLink={onOpenBinLink}
                                onExternalDrop={handleExternalDrop}
                                onBinContextMenu={onBinContextMenu}
                            />
                        ))}
                    </div>
                </nav>
            </div>

            {/* Bottom Pinned Utility Dock (exact Rclone-Sync Studio lines 400-433) */}
            <div className="flex flex-col gap-1 pt-3 border-t border-default-200/60 dark:border-white/[0.07] shrink-0">
                {appState.hasUpdateAvailable && appState.latestVersion && (
                    <button
                        type="button"
                        onClick={onQuickInstallUpdate}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-success bg-success/15 hover:bg-success/25 border border-success/30 transition-colors cursor-pointer"
                    >
                        <span className="flex items-center gap-2 min-w-0">
                            <DownloadBracketIcon className="size-4 shrink-0" />
                            <span className="truncate">Cập nhật v{appState.latestVersion}</span>
                        </span>
                        <StatusDot kind="success" />
                    </button>
                )}

                <button
                    type="button"
                    onClick={onOpenTagsModal}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-default-600 hover:bg-default-100/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer text-left"
                >
                    <IconTile icon={TagSimpleIcon} tone="orange" size="xs" />
                    <span className="flex-1 truncate">Quản lý Tag</span>
                </button>

                <button
                    type="button"
                    onClick={onOpenCacheModal}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium text-default-600 hover:bg-default-100/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer text-left"
                >
                    <span className="flex items-center gap-2.5 min-w-0">
                        <IconTile icon={HardDriveIcon} tone="violet" size="xs" />
                        <span className="truncate">Quản lý Cache</span>
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.07] text-[#cbcbcb] tabular-nums shrink-0">
                        {appState.cacheSizeText}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={onOpenUpdateModal}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium text-default-600 hover:bg-default-100/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer text-left"
                >
                    <span className="flex items-center gap-2.5 min-w-0">
                        <IconTile icon={GearIcon} tone="green" size="xs" />
                        <span className="truncate">Kiểm tra cập nhật</span>
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.07] text-[#cbcbcb] tabular-nums shrink-0">
                        v{appState.version}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={onOpenShortcutsModal}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium text-default-600 hover:bg-default-100/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer text-left"
                >
                    <span className="flex items-center gap-2.5 min-w-0">
                        <IconTile icon={KeyboardIcon} tone="graphite" size="xs" />
                        <span className="truncate">Bảng phím tắt</span>
                    </span>
                    <span className="text-[11px] text-default-400 font-mono">F1</span>
                </button>
            </div>
        </aside>
    )
}
