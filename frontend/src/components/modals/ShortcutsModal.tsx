import {
    Button,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
} from '@heroui/react'
import { Keyboard } from 'lucide-react'
import { IconTile } from '../look/IconTile'
import { SectionTitle } from '../look/SectionTitle'

const SHORTCUT_GROUPS = [
    {
        title: 'Phát lại & Sóng âm',
        items: [
            { keys: ['Space'], desc: 'Phát / Tạm dừng file đang chọn' },
            { keys: ['L'], desc: 'Bật / Tắt chế độ lặp (Loop)' },
            { keys: ['Click', 'Waveform'], desc: 'Tua tức thì đến vị trí bấm' },
            { keys: ['Kéo chuột', 'Waveform'], desc: 'Chọn vùng cắt In / Out để kéo WAV trim' },
        ],
    },
    {
        title: 'Điều hướng & Chọn nhiều',
        items: [
            { keys: ['↑', '↓'], desc: 'Chuyển nhanh lên / xuống từng file Media' },
            { keys: ['Ctrl', 'A'], desc: 'Chọn tất cả / Bỏ chọn tất cả trong khung' },
            { keys: ['Shift', 'Click'], desc: 'Chọn dải liên tiếp nhiều file' },
            { keys: ['Ctrl', 'Click'], desc: 'Chọn rời rạc từng file' },
        ],
    },
    {
        title: 'Thư viện & Giao diện',
        items: [
            { keys: ['Ctrl', 'F'], desc: 'Nhảy nhanh vào ô tìm kiếm' },
            { keys: ['Ctrl', 'B'], desc: 'Ẩn / Hiện Sidebar trái (Thư mục & Bin)' },
            { keys: ['Ctrl', 'T'], desc: 'Ẩn / Hiện ngăn kéo Tag Nhanh' },
            { keys: ['Ctrl', 'N'], desc: 'Tạo Bin mới trong thư mục hiện tại' },
            { keys: ['Ctrl', 'R'], desc: 'Làm mới danh sách & kiểm tra file ổ đĩa (F5)' },
            { keys: ['Delete'], desc: 'Gỡ các mục đang chọn khỏi Bin / Thư viện' },
            { keys: ['F1'], desc: 'Mở bảng phím tắt này' },
        ],
    },
]

export function ShortcutsModal({
    isOpen,
    onClose,
}: {
    isOpen: boolean
    onClose: () => void
}) {
    return (
        <Modal
            isOpen={isOpen}
            onOpenChange={(open) => !open && onClose()}
            size="2xl"
            backdrop="blur"
            classNames={{
                base: 'bg-[#1b1b1d] border border-white/[0.08] rounded-2xl text-foreground',
                header: 'border-b border-white/[0.08] py-4',
                footer: 'border-t border-white/[0.08] py-3',
            }}
        >
            <ModalContent>
                <ModalHeader className="flex items-center gap-3">
                    <IconTile icon={Keyboard} tone="indigo" size="md" />
                    <div>
                        <div className="text-base font-semibold">Phím tắt Z-Station Studio</div>
                        <div className="text-xs font-normal text-default-500">
                            Tối ưu tốc độ duyệt SFX, Footage & kéo thả sang phần mềm dựng phim
                        </div>
                    </div>
                </ModalHeader>

                <ModalBody className="py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {SHORTCUT_GROUPS.map((group) => (
                        <div
                            key={group.title}
                            className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-col gap-2.5 last:md:col-span-2"
                        >
                            <SectionTitle title={group.title} />
                            <div className="flex flex-col gap-2">
                                {group.items.map((row) => (
                                    <div
                                        key={row.desc}
                                        className="flex items-center justify-between gap-3 text-xs"
                                    >
                                        <span className="text-default-300">{row.desc}</span>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {row.keys.map((k) => (
                                                <kbd
                                                    key={k}
                                                    className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-[11px] font-mono text-white/90"
                                                >
                                                    {k}
                                                </kbd>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </ModalBody>

                <ModalFooter>
                    <Button size="sm" variant="flat" radius="lg" onPress={onClose}>
                        Đóng (Esc)
                    </Button>
                </ModalFooter>
            </ModalContent>
        </Modal>
    )
}
