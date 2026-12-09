# Z-Station Studio — Trình quản lý Media & SFX cho DaVinci Resolve Studio

## Cài đặt

Thoát Resolve và cửa sổ plugin, giải nén toàn bộ ZIP, chạy install_windows.bat bằng Administrator. Installer tự backup bản đang cài. Plugin giữ thư viện, Favorites, Recent, tags, collections và cache của 0.3.0. Bridge native giữ nguyên checksum.

## Chọn và chèn đoạn âm thanh

- Bấm waveform để tua; kéo chuột trái để chọn đoạn (kéo hai chiều đều được).
- Bấm In [I] / Out [O] tại vị trí đang nghe, hoặc nhấn I / O khi không nhập văn bản.
- Có thể nhập In/Out bằng giây, ba chữ số thập phân. Khoảng phải thỏa 0 ≤ In < Out ≤ thời lượng file.
- Preview bắt đầu trong đoạn chọn, dừng tại Out. Bật “Lặp đoạn” để nghe lặp. Lặp chỉ áp dụng khi đã chọn một phần file.
- “Insert đoạn chọn” gửi In/Out đến Resolve, vẫn chèn tại playhead trên track đã chọn. Nút Import vẫn import file đầy đủ vào Media Pool để giữ khả năng chỉnh lại clip.
- “Toàn bộ” xóa In/Out, trở về cách chèn cũ. Chọn file khác sẽ reset đoạn chọn; bấm lại cùng file giữ đoạn. In/Out không lưu qua lần mở plugin mới.

## Âm lượng riêng

Thanh “Âm lượng nghe thử” 0–100% và ô Tắt tiếng chỉ tác động audio preview trong plugin. Không thay đổi file gốc, volume của Resolve hay clip được chèn. Mức âm lượng, mute và lựa chọn lặp được lưu sau khi thay đổi.

## Độ chính xác và kiểm thử

- Resolve nhận startFrame/endFrame theo nguồn; plugin đọc FPS của MediaPoolItem, fallback FPS timeline cho audio không trả FPS. In/Out được làm tròn về frame gần nhất, Out được chuyển sang frame cuối của đoạn. Đoạn ngắn hơn một frame bị từ chối, không tự chèn toàn bộ file.
- Hành vi quy đổi frame và chèn đoạn đã kiểm thử mô phỏng ở 24/25/29.97/60 fps. **Chưa chạy thao tác chèn đoạn thật trong Resolve 20.2**; cần đối chiếu In/Out và độ dài trong project thử nghiệm, nhất là timeline có frame rate khác nguồn.
- Preview dùng trình phát của Electron nên việc dừng/lặp không cam kết chính xác tới từng sample; đây không phải công cụ cắt và xuất audio.
- Đã kiểm thử bằng WAV thật: kéo chọn, nhập mốc, phím I/O, dừng/lặp, reset, đổi file, âm lượng/mute sau reload. Kiểm tra cả yêu cầu Insert có/không có đoạn chọn và Import đầy đủ. Các bài hồi quy 0.3.0 vẫn qua.
- Cửa sổ tối thiểu 760×680 để đủ chỗ cho waveform và các nút mới.

## Kiểm tra nhanh sau khi cài

1. Chọn một SFX dài vài giây; đánh dấu In=1, Out=2. Nghe thử và thử Lặp đoạn.
2. Chọn A2, đặt playhead, Insert đoạn chọn; kiểm tra điểm bắt đầu trong nguồn và độ dài khoảng 1 giây (làm tròn theo frame).
3. Bấm Toàn bộ và chèn lại để kiểm tra file đầy đủ.
4. Đặt volume 30%, bật/tắt mute, đóng/mở plugin để kiểm tra lưu thiết lập. Clip trong timeline phải giữ nguyên volume nguồn.

## Quay lại bản trước

Thoát Resolve rồi cài lại ZIP 0.3.0 đã dùng tốt hoặc khôi phục từ thư mục backup mà installer in ra. Không cần xóa database.

## Phát triển

Chạy node --test tests/core.test.js. Không thêm dependency runtime. Tham chiếu API: tài liệu Scripting/README.txt đi kèm Resolve 20.2, mục MediaPool.AppendToTimeline và MediaPoolItem.GetClipProperty.
