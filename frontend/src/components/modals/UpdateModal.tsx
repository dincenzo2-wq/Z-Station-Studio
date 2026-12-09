import {
    Button,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import { ArrowsRotate as RefreshIcon, DownloadBracket as DownloadIcon } from '@zappicon/react'
import { CheckCircle2, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { invoke, onBridgeEvent } from '../../lib/bridge'
import type { UpdateCheckDto } from '../../lib/types'
import { toneButton } from '../look/buttons'
import { IconTile } from '../look/IconTile'
import { SectionTitle } from '../look/SectionTitle'
import { toastError, toastSuccess } from '../toast'

export function UpdateModal({
    isOpen,
    onClose,
    currentVersion,
    onUpdateStatus,
}: {
    isOpen: boolean
    onClose: () => void
    currentVersion: string
    onUpdateStatus: (hasUpdate: boolean, latestVersion?: string) => void
}) {
    const [checking, setChecking] = useState(false)
    const [installing, setInstalling] = useState(false)
    const [progress, setProgress] = useState<{ percent: number; message: string } | null>(null)
    const [result, setResult] = useState<UpdateCheckDto | null>(null)

    const checkNow = async () => {
        setChecking(true)
        try {
            const res = await invoke<UpdateCheckDto>('update:check')
            setResult(res)
            if (res.isSuccess) {
                onUpdateStatus(res.isUpdateAvailable, res.latestVersion)
            }
        } catch (err) {
            setResult({
                isSuccess: false,
                isUpdateAvailable: false,
                currentVersion,
                errorMessage: String(err),
            })
        } finally {
            setChecking(false)
        }
    }

    useEffect(() => {
        if (isOpen) void checkNow()
    }, [isOpen])

    useEffect(() => {
        return onBridgeEvent<{ percent: number; message: string }>('update:progress', (p) => {
            setProgress(p)
        })
    }, [])

    const handleInstall = async () => {
        setInstalling(true)
        setProgress({ percent: 5, message: 'Đang kết nối máy chủ tải bản cập nhật...' })
        try {
            const res = await invoke<{ success: boolean; message: string }>('update:apply')
            if (res.success) {
                toastSuccess('Đang khởi động lại Z-Station Studio...', res.message)
            } else {
                setProgress(null)
                toastError('Cập nhật thất bại', res.message)
            }
        } finally {
            setInstalling(false)
        }
    }

    return (
        <Modal
            isOpen={isOpen}
            onOpenChange={(open) => !open && onClose()}
            size="lg"
            backdrop="blur"
            classNames={{
                base: 'bg-[#1b1b1d] border border-white/[0.08] rounded-2xl text-foreground',
                header: 'border-b border-white/[0.08] py-4',
                footer: 'border-t border-white/[0.08] py-3',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center gap-3">
                    <IconTile
                        icon={DownloadIcon}
                        tone={result?.isUpdateAvailable ? 'green' : 'blue'}
                        size="md"
                    />
                    <div>
                        <div className="text-base font-semibold">Cập nhật Z-Station Studio</div>
                        <div className="text-xs font-normal text-default-500">
                            Tự động tải & cài đặt phiên bản mới từ GitHub Releases
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                            <SectionTitle title="Phiên bản hiện tại" />
                            <div className="text-lg font-bold mt-1 tabular-nums">
                                v{result?.currentVersion || currentVersion}
                            </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                            <SectionTitle title="Phiên bản mới nhất" />
                            <div className="text-lg font-bold mt-1 tabular-nums text-[#1ed760]">
                                {checking
                                    ? 'Đang kiểm tra...'
                                    : result?.latestVersion
                                      ? `v${result.latestVersion}`
                                      : '--'}
                            </div>
                        </div>
                    </div>

                    {progress && (
                        <div className="p-3.5 rounded-xl bg-[#1ed760]/10 border border-[#1ed760]/30 flex flex-col gap-2">
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-white">{progress.message}</span>
                                <span className="font-mono font-bold text-[#1ed760] tabular-nums">
                                    {progress.percent}%
                                </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-black/40 overflow-hidden">
                                <div
                                    className="h-full bg-[#1ed760] transition-all duration-200 rounded-full"
                                    style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {result && !checking && (
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-2">
                            {!result.isSuccess ? (
                                <div className="text-xs text-rose-400">
                                    Không thể kiểm tra cập nhật: {result.errorMessage || 'Lỗi mạng'}
                                </div>
                            ) : result.isUpdateAvailable ? (
                                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                                    <Sparkles className="size-4" />
                                    <span>Đã có phiên bản mới v{result.latestVersion} sẵn sàng cài đặt!</span>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2 text-sm font-medium text-emerald-400">
                                    <CheckCircle2 className="size-4" />
                                    <span>Bạn đang sử dụng phiên bản mới nhất.</span>
                                </div>
                            )}

                            {result.releaseNotes && (
                                <div className="mt-1 pt-2 border-t border-white/[0.06]">
                                    <SectionTitle title="Ghi chú phát hành" />
                                    <pre className="mt-1.5 text-xs text-default-300 whitespace-pre-wrap font-sans leading-relaxed max-h-40 overflow-y-auto show-scrollbar">
                                        {result.releaseNotes}
                                    </pre>
                                </div>
                            )}
                        </div>
                    )}
                </ModalBody>

                <ModalFooter className="flex items-center justify-between">
                    <Button
                        size="sm"
                        variant="flat"
                        radius="lg"
                        isLoading={checking}
                        startContent={!checking && <RefreshIcon className="size-3.5" />}
                        onPress={() => void checkNow()}
                    >
                        Kiểm tra lại
                    </Button>
                    <div className="flex items-center gap-2">
                        {result?.isUpdateAvailable && (
                            <Button
                                size="sm"
                                radius="lg"
                                isLoading={installing}
                                className={toneButton('green')}
                                startContent={!installing && <DownloadIcon className="size-3.5" />}
                                onPress={() => void handleInstall()}
                            >
                                Tải & Cài đặt ngay
                            </Button>
                        )}
                        <Button size="sm" variant="flat" radius="lg" onPress={onClose}>
                            Đóng
                        </Button>
                    </div>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
