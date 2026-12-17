import {
    Button,
    Chip,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import { Film as FilmIcon, Image as ImageIcon, Music as MusicIcon, PenNib as PenNibIcon } from '@zappicon/react'
import { ExternalLink, FolderOpen, GripVertical } from 'lucide-react'
import { invoke } from '../../lib/bridge'
import type { MediaItem } from '../../lib/types'
import { AssetTile } from '../look/AssetTile'
import { assetToneOfMedia } from '../look/assetTone'
import { toneButton } from '../look/buttons'
import { MODAL_BASE } from '../look/modal'

export function MediaPreviewModal({
    item,
    onClose,
    onStartDrag,
}: {
    item: MediaItem | null
    onClose: () => void
    onStartDrag: (item: MediaItem) => void
}) {
    if (!item) return null

    const isVideo = item.mediaType === 'video'
    const mediaSrc = item.previewUrl || item.thumbUrl

    return (
        <Modal
            isOpen={Boolean(item)}
            onOpenChange={(open) => !open && onClose()}
            size="4xl"
            backdrop="blur"
            classNames={MODAL_BASE}
        >
            <ModalContent>
                <ModalHeader className="flex items-center gap-3 pr-10">
                    <AssetTile
                        icon={
                            isVideo
                                ? FilmIcon
                                : item.mediaType === 'design'
                                  ? PenNibIcon
                                  : item.mediaType === 'image'
                                    ? ImageIcon
                                    : MusicIcon
                        }
                        tone={assetToneOfMedia(item.mediaType)}
                        size="lg"
                    />
                    <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{item.fileName}</div>
                        <div className="text-[11.5px] font-normal text-ink-2 truncate">
                            {item.folderName} • {item.resolutionBadge || item.extension} •{' '}
                            {item.fileSizeText}
                            {item.duration > 0 ? ` • ${item.durationText}` : ''}
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 flex flex-col gap-3">
                    <div className="w-full max-h-[62vh] min-h-[320px] rounded-xl bg-black/70 border border-white/[0.08] flex items-center justify-center overflow-hidden">
                        {isVideo && item.previewUrl ? (
                            <video
                                key={item.filePath}
                                src={item.previewUrl}
                                poster={item.thumbUrl}
                                controls
                                autoPlay
                                loop
                                className="max-w-full max-h-[62vh] object-contain"
                            />
                        ) : mediaSrc ? (
                            <img
                                src={mediaSrc}
                                alt={item.fileName}
                                className="max-w-full max-h-[62vh] object-contain"
                            />
                        ) : (
                            <div className="text-xs text-ink-2 py-16">
                                Không có bản xem trước cho định dạng {item.extension}. Bạn có thể mở bằng ứng dụng mặc định.
                            </div>
                        )}
                    </div>

                    {item.tags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {item.tags.map((t) => (
                                <Chip
                                    key={t}
                                    size="sm"
                                    radius="sm"
                                    variant="flat"
                                    classNames={{
                                        base: 'bg-white/[0.06] border border-white/[0.08] h-6',
                                        content: 'text-xs text-ink-2',
                                    }}
                                >
                                    {t}
                                </Chip>
                            ))}
                        </div>
                    )}
                </ModalBody>

                <ModalFooter className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Button
                            size="sm"
                            variant="flat"
                            radius="sm"
                            startContent={<FolderOpen className="size-3.5" />}
                            onPress={() =>
                                void invoke('media:openLocation', { filePath: item.filePath })
                            }
                        >
                            Mở vị trí file
                        </Button>
                        <Button
                            size="sm"
                            variant="flat"
                            radius="sm"
                            startContent={<ExternalLink className="size-3.5" />}
                            onPress={() =>
                                void invoke('media:openExternal', { filePath: item.filePath })
                            }
                        >
                            Mở bằng ứng dụng mặc định
                        </Button>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            size="sm"
                            radius="sm"
                            className={toneButton('blue')}
                            startContent={<GripVertical className="size-3.5" />}
                            onPointerDown={(e) => {
                                if (e.button === 0) onStartDrag(item)
                            }}
                        >
                            Kéo vào phần mềm
                        </Button>
                        <Button size="sm" variant="flat" radius="sm" onPress={onClose}>
                            Đóng
                        </Button>
                    </div>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
