# 0.4.0

In/Out bằng kéo waveform, phím I/O và ô nhập giây; preview dừng/lặp trong đoạn; chèn đoạn tại playhead; âm lượng/mute riêng và lưu thiết lập. Giữ nguyên bridge, các tính năng 0.3.0 và hành vi chèn toàn bộ khi không chọn đoạn.

# 0.3.0 — 2026-09-25

Incremental scan/watcher, waveform disk cache, tags, Smart Collections, duration filters, Vietnamese/fuzzy search, restore saved audio track. Preserve Resolve bridge and import/insert implementation. See README for validation and limits.

# Changelog

## 0.2.0
- Add target audio-track selection (A1/A2/A3...) using Resolve timeline `GetTrackCount` / `GetTrackName` and `AppendToTimeline(... trackIndex ...)`.
- Add waveform generation for the selected local SFX using Web Audio; click the waveform to seek.
- Add keyboard-first browsing: Up/Down select, Space preview, Enter insert, Ctrl+Enter import, Ctrl+F focus search, Esc clear/close.
- Add format and library filters, persisted between launches.
- Add Find Similar based on selected file/folder concepts.
- Add Reveal in Explorer button and right-click shortcut.
- Persist Auto Preview, sort mode, filters and preferred audio track.
- Improve Vietnamese aliases for glass/wood/bass concepts.
- Keep Resolve Studio 20.2 bridge v2.0.0, Media Pool import fix, and macOS `._*` exclusion.

## 0.1.4
- Fix Media Pool import through Resolve 20.2 Workflow Integration.
- Prefer `MediaPool.ImportMedia([path])`, then fall back to both `MediaStorage.AddItemListToMediaPool` call forms.
- Normalize Workflow Integration collection results that may be numeric-keyed objects instead of native JavaScript arrays.
- Reuse an existing MediaPoolItem when the same SFX is already imported, avoiding duplicate Media Pool entries.
- Add file existence validation and detailed import diagnostics.
- Apply the same collection normalization to `AppendToTimeline`.
- Keep Resolve 20.2 bridge v2.0.0 and macOS `._*` filtering.

## 0.1.3
- Target DaVinci Resolve Studio 20.2.
- Bundles the exact `WorkflowIntegration.node` supplied from the user's Resolve 20.2 Developer package.
- Prefers the bundled bridge before Developer SDK fallback paths.
- Uses Blackmagic's synchronous `Initialize()` + `GetResolve()` path first, then promise APIs as fallback.
- Adds stage-by-stage bridge diagnostics (`require`, `GetInfo`, `Initialize`, `GetResolve`) and runtime version info.
- Keeps the macOS `._*` metadata exclusion from v0.1.1+.

## v0.1.2
- Fix Resolve bridge auto-discovery trên Windows.
- Installer luôn refresh `WorkflowIntegration.node` từ Resolve Developer SDK.
- Thêm nút **Kết nối lại Resolve** và chẩn đoán bridge chi tiết.
- Cải thiện Insert at Playhead với timeline start frame/timecode và drop-frame cơ bản.
- Giữ nguyên fix bỏ qua file macOS `._*`.

## 0.1.1
- Ignore macOS AppleDouble metadata files whose filename starts with `._`.
- Automatically rebuild an older index on first launch so existing `._` entries disappear without a manual rescan.

## 0.1.0
- First functional prototype.
- Local recursive SFX indexing.
- Filename/folder/fuzzy/synonym/Vietnamese alias search.
- HTML5 audio preview.
- Favorites/recent/usage ranking.
- Resolve Media Pool import.
- Experimental insert-at-playhead.
