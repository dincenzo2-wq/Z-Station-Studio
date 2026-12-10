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
    Sparkles,
    Unlink,
} from 'lucide-react'
import { invoke } from '../../lib/bridge'
import type { AppState, BinNode, SmartRelinkScanResult } from '../../lib/types'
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
                base: 'bg-[#181818] border border-white/[0.08] rounded-2xl text-white shadow-[0_16px_48px_rgba(0,0,0,0.75)]',
                header: 'border-b border-white/[0.06] px-6 py-4',
                body: 'px-6 py-5 gap-3',
                footer: 'border-t border-white/[0.06] px-6 py-3',
                closeButton:
                    'text-[#b3b3b3] hover:text-white hover:bg-[#282828] rounded-full top-3.5 right-3.5',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center justify-between gap-3 pr-12">
                    <div className="flex items-center gap-3">
                        <div className="flex size-9 items-center justify-center rounded-full bg-[#1ed760] text-black">
                            <Link2 className="size-4 stroke-[2.4]" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[15px] font-bold text-white">
                                {scanResult
                                    ? 'Kết quả Smart Relink Engine'
                                    : `Smart Relink Thư mục (${items.length})`}
                            </span>
                            <span className="text-[11px] font-normal text-[#b3b3b3]">
                                {scanResult
                                    ? `Đã lập chỉ mục ${scanResult.indexedFileCount.toLocaleString()} file & ${scanResult.indexedDirCount.toLocaleString()} thư mục trong ${scanResult.elapsedMs}ms`
                                    : 'Quét 1 lượt (Single-Pass) • Loang vết dầu • Khớp 4 vòng an toàn cho ổ Cloud'}
                            </span>
                        </div>
                    </div>

                    {!scanResult && (
                        <Button
                            size="sm"
                            radius="full"
                            isLoading={scanning && !busyId}
                            onPress={() => void runSmartScan(null)}
                            startContent={!(scanning && !busyId) && <Sparkles className="size-3.5" />}
                            className="bg-[#1ed760] font-bold text-black shrink-0"
                        >
                            Quét &amp; Relink...
                        </Button>
                    )}
                </ModalHeader>

                <ModalBody>
                    {!scanResult ? (
                        items.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-10 text-center gap-2 text-[#b3b3b3]">
                                <CheckCircle2 className="size-8 text-[#1ed760]" />
                                <div className="text-sm font-semibold text-white">
                                    Tất cả thư mục đều đã liên kết đầy đủ!
                                </div>
                                <div className="text-xs text-[#b3b3b3]">
                                    Bạn vẫn có thể bấm <strong>Quét &amp; Relink...</strong> để quét file Offline bị mất.
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                {items.map(({ bin, breadcrumb, isBroken }) => {
                                    const busy = busyId === bin.id
                                    return (
                                        <div
                                            key={bin.id}
                                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#121212] px-4 py-2.5"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span
                                                        className={`inline-block size-2 rounded-full shrink-0 ${
                                                            isBroken ? 'bg-[#ffa42b]' : 'bg-[#7c7c7c]'
                                                        }`}
                                                    />
                                                    <span className="text-[13px] font-semibold text-white truncate">
                                                        {breadcrumb}
                                                    </span>
                                                    <span className="text-[11px] text-[#b3b3b3] shrink-0 tabular-nums">
                                                        ({bin.totalCount})
                                                    </span>
                                                </div>
                                                <div
                                                    className={`mt-0.5 pl-4 font-mono text-[11px] truncate ${
                                                        isBroken ? 'text-[#ffa42b]' : 'text-[#8e8e8e]'
                                                    }`}
                                                    title={bin.linkedPath || undefined}
                                                >
                                                    {isBroken
                                                        ? `Mất link: ${bin.linkedPath}`
                                                        : 'Chưa liên kết thư mục ổ đĩa'}
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <Button
                                                    size="sm"
                                                    radius="full"
                                                    isLoading={busy}
                                                    onPress={() => void runSmartScan(bin.id)}
                                                    startContent={
                                                        !busy && <FolderOpen className="size-3.5" />
                                                    }
                                                    className="h-7 bg-[#1f1f1f] hover:bg-[#1ed760] hover:text-black text-white px-3 text-[11.5px] font-semibold transition-colors"
                                                >
                                                    Relink...
                                                </Button>

                                                {isBroken && (
                                                    <Button
                                                        isIconOnly
                                                        size="sm"
                                                        radius="full"
                                                        variant="flat"
                                                        isDisabled={busy}
                                                        onPress={() => void handleQuickUnlink(bin)}
                                                        title="Hủy liên kết Bin này (giữ nguyên Bin con)"
                                                        className="h-7 w-7 bg-[#f3727f]/15 text-[#f3727f] hover:bg-[#f3727f]/25"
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
                            {/* Step 4 Filter Pills */}
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setFilter('matched')}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                                        filter === 'matched'
                                            ? 'bg-[#1ed760] text-black'
                                            : 'bg-[#242424] text-[#e5e5e5] hover:bg-[#2e2e2e]'
                                    }`}
                                >
                                    <CheckCircle2 className="size-3.5" />
                                    Khớp tự động (
                                    {scanResult.matchedBins.length + scanResult.matchedFiles.length})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFilter('ambiguous')}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                                        filter === 'ambiguous'
                                            ? 'bg-[#ffa42b] text-black'
                                            : 'bg-[#242424] text-[#e5e5e5] hover:bg-[#2e2e2e]'
                                    }`}
                                >
                                    <AlertTriangle className="size-3.5" />
                                    Cần xác nhận ({scanResult.ambiguousFiles.length})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFilter('unmatched')}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                                        filter === 'unmatched'
                                            ? 'bg-[#f3727f] text-black'
                                            : 'bg-[#242424] text-[#e5e5e5] hover:bg-[#2e2e2e]'
                                    }`}
                                >
                                    <FileQuestion className="size-3.5" />
                                    Không tìm thấy ({scanResult.unmatchedFiles.length})
                                </button>
                            </div>

                            {/* Matched Tab */}
                            {filter === 'matched' && (
                                <div className="flex flex-col gap-2">
                                    {scanResult.matchedBins.length === 0 &&
                                    scanResult.matchedFiles.length === 0 ? (
                                        <div className="py-8 text-center text-xs text-[#b3b3b3]">
                                            Không có mục nào khớp tự động. Hãy kiểm tra tab Cần xác nhận hoặc Không tìm thấy.
                                        </div>
                                    ) : (
                                        <>
                                            {scanResult.matchedBins.map((b) => (
                                                <div
                                                    key={b.binId}
                                                    className="flex items-start gap-3 rounded-xl border border-[#1ed760]/25 bg-[#121212] px-3.5 py-2.5"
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
                                                            <span className="text-[12.5px] font-semibold text-white">
                                                                [Bin] {b.binName}
                                                            </span>
                                                            <span className="rounded-full bg-[#1ed760]/15 px-2 py-0.5 text-[10px] font-semibold text-[#1ed760]">
                                                                {b.matchMethod}
                                                            </span>
                                                        </div>
                                                        <div className="mt-0.5 font-mono text-[11px] text-[#1ed760] truncate">
                                                            → {b.newPath}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}

                                            {scanResult.matchedFiles.map((f) => (
                                                <div
                                                    key={f.oldPath}
                                                    className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-[#121212] px-3.5 py-2.5"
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
                                                            <span className="text-[12.5px] font-semibold text-white truncate">
                                                                {f.fileName}
                                                            </span>
                                                            <span className="rounded-full bg-[#1ed760]/15 px-2 py-0.5 text-[10px] font-semibold text-[#1ed760]">
                                                                {f.matchMethod}
                                                            </span>
                                                        </div>
                                                        <div className="mt-0.5 font-mono text-[11px] text-[#b3b3b3] truncate">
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
                                        <div className="py-8 text-center text-xs text-[#b3b3b3]">
                                            Không có file nào bị trùng lặp hoặc nghi ngờ.
                                        </div>
                                    ) : (
                                        scanResult.ambiguousFiles.map((f) => (
                                            <div
                                                key={f.oldPath}
                                                className="flex flex-col gap-2 rounded-xl border border-[#ffa42b]/30 bg-[#121212] p-3.5"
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
                                                        <span className="text-[12.5px] font-semibold text-white truncate">
                                                            {f.fileName}
                                                        </span>
                                                    </div>
                                                    <span className="rounded-full bg-[#ffa42b]/15 px-2 py-0.5 text-[10px] font-semibold text-[#ffa42b] shrink-0">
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
                                                                        ? 'bg-[#1ed760]/15 border-[#1ed760]/50 text-white'
                                                                        : 'bg-[#1c1c1c] border-white/[0.06] text-[#b3b3b3] hover:text-white'
                                                                }`}
                                                            >
                                                                <span className="font-mono truncate">
                                                                    {c.path}
                                                                </span>
                                                                <span className="shrink-0 text-[10px] text-[#b3b3b3] tabular-nums">
                                                                    {c.sizeText} • {c.modifiedText}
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
                                        <div className="py-8 text-center text-xs text-[#b3b3b3]">
                                            Không có file nào bị bỏ sót!
                                        </div>
                                    ) : (
                                        scanResult.unmatchedFiles.map((f) => {
                                            const forcedPath = selectedFileMap[f.oldPath]
                                            return (
                                                <div
                                                    key={f.oldPath}
                                                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#121212] px-3.5 py-2.5"
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-[12.5px] font-semibold text-white truncate">
                                                            {f.fileName}
                                                        </div>
                                                        <div className="font-mono text-[11px] text-[#8e8e8e] truncate">
                                                            {forcedPath
                                                                ? `→ Force Link: ${forcedPath}`
                                                                : `Cũ: ${f.oldPath}`}
                                                        </div>
                                                    </div>
                                                    <Button
                                                        size="sm"
                                                        radius="full"
                                                        onPress={() =>
                                                            void handleForceLink(
                                                                f.oldPath,
                                                                f.fileName
                                                            )
                                                        }
                                                        className={
                                                            forcedPath
                                                                ? 'h-7 bg-[#1ed760] text-black font-bold text-[11px]'
                                                                : 'h-7 bg-[#1f1f1f] hover:bg-[#2a2a2a] text-white text-[11px]'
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
                            radius="full"
                            variant="flat"
                            onPress={() => setScanResult(null)}
                            startContent={<ArrowLeft className="size-3.5" />}
                            className="bg-[#1f1f1f] text-[#cbcbcb] hover:text-white"
                        >
                            Quay lại danh sách
                        </Button>

                        <Button
                            size="sm"
                            radius="full"
                            isLoading={applying}
                            isDisabled={totalSelectedCount === 0}
                            onPress={() => void handleApplyRelink()}
                            className="bg-[#1ed760] px-5 font-bold text-black"
                        >
                            Áp dụng Relink ({totalSelectedCount} mục)
                        </Button>
                    </ModalFooter>
                )}
            </ModalContent>
        </Modal>
    )
}
