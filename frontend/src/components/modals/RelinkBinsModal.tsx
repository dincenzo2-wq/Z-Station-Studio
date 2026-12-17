import { useMemo, useState } from 'react'
import {
    Button,
    Checkbox,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import {
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    FileQuestion,
    FolderOpen,
    Link2,
    Unlink,
} from 'lucide-react'
import { Folder as FolderIcon } from '@zappicon/react'
import { invoke } from '../../lib/bridge'
import type { AppState, BinNode, SmartRelinkScanResult } from '../../lib/types'
import { AssetTile } from '../look/AssetTile'
import { assetToneOfBin } from '../look/assetTone'
import { IconTile } from '../look/IconTile'
import { MODAL_BASE, MODAL_SUBTITLE, MODAL_TITLE } from '../look/modal'
import { toastError, toastSuccess } from '../toast'

interface FlatBinEntry {
    bin: BinNode
    breadcrumb: string
    isBroken: boolean
}

function collectNeedsRelink(nodes: BinNode[], parentPath = ''): FlatBinEntry[] {
    const out: FlatBinEntry[] = []
    for (const node of nodes) {
        const crumb = parentPath ? `${parentPath} / ${node.name}` : node.name
        const isBroken = Boolean(node.linkedPath) && node.isLinkValid === false
        const isUnlinked = !node.linkedPath
        if (isBroken || isUnlinked) {
            out.push({ bin: node, breadcrumb: crumb, isBroken })
        }
        if (node.children?.length) {
            out.push(...collectNeedsRelink(node.children, crumb))
        }
    }
    return out.sort((a, b) => Number(b.isBroken) - Number(a.isBroken))
}

interface RelinkBinsModalProps {
    isOpen: boolean
    onClose: () => void
    bins: BinNode[]
    onUnlink: (id: string) => Promise<void>
    onApplied: (appState: AppState) => void
}

type ReviewFilter = 'matched' | 'ambiguous' | 'unmatched'

export function RelinkBinsModal({
    isOpen,
    onClose,
    bins,
    onUnlink,
    onApplied,
}: RelinkBinsModalProps) {
    const [scanning, setScanning] = useState(false)
    const [applying, setApplying] = useState(false)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [scanResult, setScanResult] = useState<SmartRelinkScanResult | null>(null)
    const [filter, setFilter] = useState<ReviewFilter>('matched')

    // User selections in Step 4 review
    const [selectedFileMap, setSelectedFileMap] = useState<Record<string, string>>({})
    const [checkedFiles, setCheckedFiles] = useState<Record<string, boolean>>({})
    const [checkedBins, setCheckedBins] = useState<Record<string, boolean>>({})

    const items = useMemo(() => collectNeedsRelink(bins), [bins])

    const runSmartScan = async (parentBinId: string | null) => {
        setScanning(true)
        if (parentBinId) setBusyId(parentBinId)
        try {
            const res = await invoke<SmartRelinkScanResult>('relink:scan', { parentBinId })
            if (!res || res.cancelled) return

            setScanResult(res)

            const nextFileMap: Record<string, string> = {}
            const nextCheckedFiles: Record<string, boolean> = {}
            for (const f of res.matchedFiles) {
                if (f.selectedNewPath) {
                    nextFileMap[f.oldPath] = f.selectedNewPath
                    nextCheckedFiles[f.oldPath] = true
                }
            }
            for (const f of res.ambiguousFiles) {
                if (f.selectedNewPath) {
                    nextFileMap[f.oldPath] = f.selectedNewPath
                    nextCheckedFiles[f.oldPath] = false // user explicitly reviews Ambiguous
                }
            }

            const nextCheckedBins: Record<string, boolean> = {}
            for (const b of res.matchedBins) {
                nextCheckedBins[b.binId] = true
            }

            setSelectedFileMap(nextFileMap)
            setCheckedFiles(nextCheckedFiles)
            setCheckedBins(nextCheckedBins)

            // Auto-select most informative tab
            if (res.matchedFiles.length > 0 || res.matchedBins.length > 0) {
                setFilter('matched')
            } else if (res.ambiguousFiles.length > 0) {
                setFilter('ambiguous')
            } else {
                setFilter('unmatched')
            }
        } catch (err) {
            toastError('Quét Smart Relink thất bại', String(err))
        } finally {
            setScanning(false)
            setBusyId(null)
        }
    }

    const handleForceLink = async (oldPath: string, fileName: string) => {
        try {
            const res = await invoke<{ path: string | null }>('relink:pickFile', {
                title: `Force Link — Chọn file thay thế cho "${fileName}"`,
            })
            if (!res?.path) return
            setSelectedFileMap((prev) => ({ ...prev, [oldPath]: res.path! }))
            setCheckedFiles((prev) => ({ ...prev, [oldPath]: true }))
            toastSuccess(`Đã chọn file thay thế cho "${fileName}"`)
        } catch (err) {
            toastError('Force Link thất bại', String(err))
        }
    }

    const totalSelectedCount = useMemo(() => {
        if (!scanResult) return 0
        const fileCount = Object.entries(checkedFiles).filter(
            ([oldP, checked]) => checked && Boolean(selectedFileMap[oldP])
        ).length
        const binCount = Object.values(checkedBins).filter(Boolean).length
        return fileCount + binCount
    }, [scanResult, checkedFiles, selectedFileMap, checkedBins])

    const handleApplyRelink = async () => {
        if (!scanResult) return
        setApplying(true)
        try {
            const fileLinks = Object.entries(checkedFiles)
                .filter(([oldP, checked]) => checked && Boolean(selectedFileMap[oldP]))
                .map(([oldPath]) => ({ oldPath, newPath: selectedFileMap[oldPath] }))

            const binLinks = scanResult.matchedBins
                .filter((b) => checkedBins[b.binId])
                .map((b) => ({ binId: b.binId, newPath: b.newPath }))

            const res = await invoke<{
                appliedFiles: number
                appliedBins: number
                addedFromSync: number
                appState: AppState
            }>('relink:apply', { fileLinks, binLinks })

            if (res?.appState) {
                onApplied(res.appState)
            }
            toastSuccess(
                `Relink hoàn tất: ${res?.appliedBins ?? 0} Bin, ${res?.appliedFiles ?? 0} file (+${res?.addedFromSync ?? 0} file mới)`
            )
            setScanResult(null)
        } catch (err) {
            toastError('Áp dụng Relink thất bại', String(err))
        } finally {
            setApplying(false)
        }
    }

    const handleQuickUnlink = async (bin: BinNode) => {
        setBusyId(bin.id)
        try {
            await onUnlink(bin.id)
        } catch (err) {
            toastError('Hủy liên kết thất bại', String(err))
        } finally {
            setBusyId(null)
        }
    }

    const handleModalClose = () => {
        setScanResult(null)
        onClose()
    }

    return (
        <Modal
            isOpen={isOpen}
            onClose={handleModalClose}
            size="3xl"
            scrollBehavior="inside"
            backdrop="blur"
            classNames={{
                ...MODAL_BASE,
                header: 'border-b border-white/[0.08] px-6 py-4',
                body: 'px-6 py-5 gap-3',
                footer: 'border-t border-white/[0.08] px-6 py-3',
                closeButton: 'text-ink-3 hover:text-ink hover:bg-white/[0.06] rounded-lg top-3.5 right-3.5',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center justify-between gap-3 pr-12">
                    <div className="flex items-center gap-3 min-w-0">
                        <IconTile icon={Link2} size="md" />
                        <div className="flex flex-col min-w-0">
                            <span className={MODAL_TITLE}>
                                {scanResult
                                    ? 'Kết quả Smart Relink'
                                    : `Smart Relink thư mục (${items.length})`}
                            </span>
                            <span className={MODAL_SUBTITLE}>
                                {scanResult
                                    ? `Đã lập chỉ mục ${scanResult.indexedFileCount.toLocaleString('vi-VN')} file & ${scanResult.indexedDirCount.toLocaleString('vi-VN')} thư mục trong ${scanResult.elapsedMs}ms`
                                    : 'Quét 1 lượt (single-pass) · Loang vết dầu · Khớp 4 vòng an toàn cho ổ cloud'}
                            </span>
                        </div>
                    </div>

                    {!scanResult && (
                        <Button
                            size="sm"
                            radius="sm"
                            isLoading={scanning && !busyId}
                            onPress={() => void runSmartScan(null)}
                            startContent={!(scanning && !busyId) && <Link2 className="size-3.5" />}
                            className="h-8 bg-[#1ed760] text-[#04140a] text-xs font-semibold hover:bg-[#3ae278] transition-colors shrink-0"
                        >
                            Quét &amp; Relink...
                        </Button>
                    )}
                </ModalHeader>

                <ModalBody>
                    {!scanResult ? (
                        items.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 text-center gap-2">
                                <CheckCircle2 className="size-7 text-[#4cc38a]" />
                                <div className="text-sm font-medium text-ink">
                                    Tất cả thư mục đều đã liên kết đầy đủ
                                </div>
                                <div className="text-xs text-ink-2">
                                    Bạn vẫn có thể bấm <strong className="font-medium text-ink">Quét &amp; Relink...</strong> để quét file offline bị mất.
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                {items.map(({ bin, breadcrumb, isBroken }) => {
                                    const busy = busyId === bin.id
                                    return (
                                        <div
                                            key={bin.id}
                                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-canvas px-4 py-2.5"
                                        >
                                            <div className="flex items-start gap-3 min-w-0 flex-1">
                                                <AssetTile
                                                    icon={FolderIcon}
                                                    tone={assetToneOfBin({ id: bin.id, name: bin.name })}
                                                    size="sm"
                                                    className="mt-0.5"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[13px] font-medium text-ink truncate">
                                                            {breadcrumb}
                                                        </span>
                                                        <span className="text-[11px] font-mono text-ink-3 shrink-0 tabular-nums">
                                                            ({bin.totalCount})
                                                        </span>
                                                        {isBroken && (
                                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#d6a24a] shrink-0">
                                                                <span className="size-1.5 rounded-full bg-[#d6a24a]" />
                                                                Mất link
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div
                                                        className={`mt-0.5 font-mono text-[11px] truncate ${
                                                            isBroken ? 'text-[#d6a24a]' : 'text-ink-3'
                                                        }`}
                                                        title={bin.linkedPath || undefined}
                                                    >
                                                        {isBroken
                                                            ? bin.linkedPath
                                                            : 'Chưa liên kết thư mục ổ đĩa'}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <Button
                                                    size="sm"
                                                    radius="sm"
                                                    isLoading={busy}
                                                    onPress={() => void runSmartScan(bin.id)}
                                                    startContent={
                                                        !busy && <FolderOpen className="size-3.5" />
                                                    }
                                                    className="h-8 bg-white/[0.06] hover:bg-white/[0.10] text-ink px-3 text-xs font-medium border border-white/[0.08] transition-colors"
                                                >
                                                    Relink...
                                                </Button>

                                                {isBroken && (
                                                    <Button
                                                        isIconOnly
                                                        size="sm"
                                                        radius="sm"
                                                        variant="flat"
                                                        isDisabled={busy}
                                                        onPress={() => void handleQuickUnlink(bin)}
                                                        title="Hủy liên kết Bin này (giữ nguyên Bin con)"
                                                        className="size-8 min-w-8 bg-[#e5676c]/12 text-[#e5676c] hover:bg-[#e5676c]/20"
                                                    >
                                                        <Unlink className="size-3.5" />
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )
                    ) : (
                        <div className="flex flex-col gap-3">
                            {/* Step 4 review filter: one quiet segmented control */}
                            <div
                                role="tablist"
                                aria-label="Lọc kết quả relink"
                                className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-[#0f1113] ring-1 ring-inset ring-white/[0.06] self-start"
                            >
                                {(
                                    [
                                        {
                                            id: 'matched' as const,
                                            icon: CheckCircle2,
                                            label: `Khớp tự động (${scanResult.matchedBins.length + scanResult.matchedFiles.length})`,
                                        },
                                        {
                                            id: 'ambiguous' as const,
                                            icon: AlertTriangle,
                                            label: `Cần xác nhận (${scanResult.ambiguousFiles.length})`,
                                        },
                                        {
                                            id: 'unmatched' as const,
                                            icon: FileQuestion,
                                            label: `Không tìm thấy (${scanResult.unmatchedFiles.length})`,
                                        },
                                    ]
                                ).map((tab) => {
                                    const TabIcon = tab.icon
                                    const active = filter === tab.id
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            onClick={() => setFilter(tab.id)}
                                            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                                                active
                                                    ? 'bg-[#25292e] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
                                                    : 'text-ink-3 hover:text-ink'
                                            }`}
                                        >
                                            <TabIcon className="size-3.5" />
                                            {tab.label}
                                        </button>
                                    )
                                })}
                            </div>

                            {/* Matched Tab */}
                            {filter === 'matched' && (
                                <div className="flex flex-col gap-2">
                                    {scanResult.matchedBins.length === 0 &&
                                    scanResult.matchedFiles.length === 0 ? (
                                        <div className="py-8 text-center text-xs text-[#a0a5ad]">
                                            Không có mục nào khớp tự động. Hãy kiểm tra tab Cần xác nhận hoặc Không tìm thấy.
                                        </div>
                                    ) : (
                                        <>
                                            {scanResult.matchedBins.map((b) => (
                                                <div
                                                    key={b.binId}
                                                    className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-canvas px-3.5 py-2.5"
                                                >
                                                    <Checkbox
                                                        size="sm"
                                                        isSelected={Boolean(checkedBins[b.binId])}
                                                        onValueChange={(v) =>
                                                            setCheckedBins((prev) => ({
                                                                ...prev,
                                                                [b.binId]: v,
                                                            }))
                                                        }
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-[13px] font-medium text-ink">
                                                                [Bin] {b.binName}
                                                            </span>
                                                            <span className="rounded-md bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 text-[11px] font-mono text-ink-2">
                                                                {b.matchMethod}
                                                            </span>
                                                        </div>
                                                        <div className="mt-0.5 font-mono text-[11px] text-ink-2 truncate">
                                                            → {b.newPath}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}

                                            {scanResult.matchedFiles.map((f) => (
                                                <div
                                                    key={f.oldPath}
                                                    className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-canvas px-3.5 py-2.5"
                                                >
                                                    <Checkbox
                                                        size="sm"
                                                        isSelected={Boolean(checkedFiles[f.oldPath])}
                                                        onValueChange={(v) =>
                                                            setCheckedFiles((prev) => ({
                                                                ...prev,
                                                                [f.oldPath]: v,
                                                            }))
                                                        }
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-[13px] font-medium text-ink truncate">
                                                                {f.fileName}
                                                            </span>
                                                            <span className="rounded-md bg-white/[0.06] border border-white/[0.08] px-1.5 py-0.5 text-[11px] font-mono text-ink-2">
                                                                {f.matchMethod}
                                                            </span>
                                                        </div>
                                                        <div className="mt-0.5 font-mono text-[11px] text-ink-2 truncate">
                                                            → {selectedFileMap[f.oldPath]}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </>
                                    )}
                                </div>
                            )}

                            {/* Ambiguous Tab */}
                            {filter === 'ambiguous' && (
                                <div className="flex flex-col gap-2.5">
                                    {scanResult.ambiguousFiles.length === 0 ? (
                                        <div className="py-8 text-center text-xs text-[#a0a5ad]">
                                            Không có file nào bị trùng lặp hoặc nghi ngờ.
                                        </div>
                                    ) : (
                                        scanResult.ambiguousFiles.map((f) => (
                                            <div
                                                key={f.oldPath}
                                                className="flex flex-col gap-2 rounded-xl border border-[#d6a24a]/25 bg-canvas p-3.5"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <Checkbox
                                                            size="sm"
                                                            isSelected={Boolean(
                                                                checkedFiles[f.oldPath]
                                                            )}
                                                            onValueChange={(v) =>
                                                                setCheckedFiles((prev) => ({
                                                                    ...prev,
                                                                    [f.oldPath]: v,
                                                                }))
                                                            }
                                                        />
                                                        <span className="text-[13px] font-medium text-ink truncate">
                                                            {f.fileName}
                                                        </span>
                                                    </div>
                                                    <span className="rounded-md bg-[#d6a24a]/12 border border-[#d6a24a]/25 px-1.5 py-0.5 text-[11px] font-mono text-[#d6a24a] shrink-0">
                                                        {f.matchMethod}
                                                    </span>
                                                </div>
                                                <div className="flex flex-col gap-1 pl-6">
                                                    {f.candidates.map((c) => {
                                                        const active =
                                                            selectedFileMap[f.oldPath] === c.path
                                                        return (
                                                            <button
                                                                key={c.path}
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedFileMap((prev) => ({
                                                                        ...prev,
                                                                        [f.oldPath]: c.path,
                                                                    }))
                                                                    setCheckedFiles((prev) => ({
                                                                        ...prev,
                                                                        [f.oldPath]: true,
                                                                    }))
                                                                }}
                                                                className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] border transition-colors cursor-pointer ${
                                                                    active
                                                                        ? 'bg-[#1ed760]/12 border-[#1ed760]/40 text-ink'
                                                                        : 'bg-white/[0.03] border-white/[0.06] text-ink-2 hover:text-ink hover:border-white/[0.12]'
                                                                }`}
                                                            >
                                                                <span className="font-mono truncate">
                                                                    {c.path}
                                                                </span>
                                                                <span className="shrink-0 text-[11px] font-mono text-ink-3 tabular-nums">
                                                                    {c.sizeText} · {c.modifiedText}
                                                                </span>
                                                            </button>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}

                            {/* Unmatched Tab with Force Link */}
                            {filter === 'unmatched' && (
                                <div className="flex flex-col gap-2">
                                    {scanResult.unmatchedFiles.length === 0 ? (
                                        <div className="py-8 text-center text-xs text-ink-2">
                                            Không có file nào bị bỏ sót
                                        </div>
                                    ) : (
                                        scanResult.unmatchedFiles.map((f) => {
                                            const forcedPath = selectedFileMap[f.oldPath]
                                            return (
                                                <div
                                                    key={f.oldPath}
                                                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-canvas px-3.5 py-2.5"
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-[13px] font-medium text-ink truncate">
                                                            {f.fileName}
                                                        </div>
                                                        <div className="font-mono text-[11px] text-ink-3 truncate">
                                                            {forcedPath
                                                                ? `→ Force Link: ${forcedPath}`
                                                                : `Cũ: ${f.oldPath}`}
                                                        </div>
                                                    </div>
                                                    <Button
                                                        size="sm"
                                                        radius="sm"
                                                        onPress={() =>
                                                            void handleForceLink(
                                                                f.oldPath,
                                                                f.fileName
                                                            )
                                                        }
                                                        className={
                                                            forcedPath
                                                                ? 'h-8 bg-[#1ed760] hover:bg-[#3ae278] text-[#04140a] font-semibold text-xs px-3'
                                                                : 'h-8 bg-white/[0.06] hover:bg-white/[0.10] text-ink text-xs font-medium px-3 border border-white/[0.08]'
                                                        }
                                                    >
                                                        {forcedPath ? 'Đổi file...' : 'Force Link...'}
                                                    </Button>
                                                </div>
                                            )
                                        })
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </ModalBody>

                {scanResult && (
                    <ModalFooter className="flex items-center justify-between gap-3">
                        <Button
                            size="sm"
                            radius="sm"
                            variant="flat"
                            onPress={() => setScanResult(null)}
                            startContent={<ArrowLeft className="size-3.5" />}
                            className="h-8 bg-white/[0.06] hover:bg-white/[0.10] text-ink-2 hover:text-ink text-xs font-medium border border-white/[0.08] transition-colors"
                        >
                            Quay lại danh sách
                        </Button>

                        <Button
                            size="sm"
                            radius="sm"
                            isLoading={applying}
                            isDisabled={totalSelectedCount === 0}
                            onPress={() => void handleApplyRelink()}
                            className="h-8 bg-[#1ed760] hover:bg-[#3ae278] px-4 text-xs font-semibold text-[#04140a] transition-colors"
                        >
                            Áp dụng Relink ({totalSelectedCount} mục)
                        </Button>
                    </ModalFooter>
                )}
            </ModalContent>
        </Modal>
    )
}
