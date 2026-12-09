# Kiểm thử Z-Station Studio

Ngày: 2026-09-25. Windows; Node v24.19.0; giao diện chạy trong Microsoft Edge headless.

- Kiểm tra cú pháp tất cả JavaScript: PASS.
- 6 nhóm kiểm thử lõi: PASS.
- Giao diện: search Việt–Anh, duration filter, tags, lưu/mở lại Smart Collections, cache hit, yêu cầu Insert A2 mô phỏng, xóa file qua watcher, kích thước 1040×760 và 760×680: PASS; không có lỗi JavaScript trang.
- WAV thật 1 giây: metadata, decode, lưu/tái dùng waveform, playback và seek với tên Unicode/#: PASS.
- Bridge native giữ nguyên; thêm startFrame/endFrame chỉ khi có In/Out. Kiểm thử Insert mô phỏng có/không có trim: PASS.
- SHA-256 WorkflowIntegration.node giống bản đã cài: 88bdaeafcc6c23094905fb00b5579293d6b272d7424ec74e9a903d760386a5a6.
- Chưa cài 0.4.0 vào ProgramData, chưa chèn clip thật trong Resolve và chưa chạy installer với quyền admin.
- Chưa kiểm thử bộ giải mã của Resolve cho mọi định dạng, tải lớn/ổ mạng hay giới hạn 2.000 cache.

## Kết quả tự động

```text
✔ incremental scan reuses metadata; excludes AppleDouble; deduplicates; detects changes/deletions/offline roots (5.3649ms)
✔ watcher receives native changes and debounces bursts (1312.4697ms)
✔ Vietnamese phrases, đ, fuzzy, exact ranking, duration boundaries, unknown values (1.305ms)
✔ IPC migration, serialized settings, persistent cache, invalidation, duration persistence (12.1275ms)
✔ Resolve regression: object collections, existing item reuse, fallback import, playhead and A2 (3.1821ms)
✔ trim: 24/25/29.97/60 fps, range validation, source cap, full clip (0.3293ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1382.7659

PASS: UI search, duration, tags, collection persistence, cached waveform, A2 insert request (mock), watcher removal, 1040/760 layouts; no page errors.

PASS: real WAV metadata, decode, waveform cache reuse, playback and seek with Unicode/# filename.

PASS: In/Out fields, I/O keys, reverse drag, invalid range, same-file retention, file-change reset, selected/full IPC, unchanged Media Pool import, preview end/loop, volume/mute persistence, compact layout.
```
