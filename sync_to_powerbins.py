"""
Script đồng bộ Cây thư mục ảo từ sfx-settings-sync.json vào DaVinci Resolve Media Pool
HỖ TRỢ ĐỒNG BỘ THÔNG MINH (INCREMENTAL SYNC):
- Bỏ qua thư mục đã tồn tại, chỉ tạo thư mục mới.
- Bỏ qua file đã import rồi, chỉ import các file mới thêm vào.
- Không bao giờ bị chạy lại từ đầu hay trùng lặp file.
"""

import os
import sys
import json
import time
import ctypes

FILE_ATTRIBUTE_OFFLINE = 0x1000
FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS = 0x400000

# Đường dẫn Scripting API của Blackmagic DaVinci Resolve
RESOLVE_SCRIPT_MODULES = r"C:\ProgramData\Blackmagic Design\DaVinci Resolve\Support\Developer\Scripting\Modules"
if RESOLVE_SCRIPT_MODULES not in sys.path:
    sys.path.append(RESOLVE_SCRIPT_MODULES)

try:
    import DaVinciResolveScript as bmd
except ImportError:
    print("[ERROR] Không tìm thấy module DaVinciResolveScript. Hãy đảm bảo DaVinci Resolve đã được cài đặt.")
    sys.exit(1)

SYNC_JSON_PATH = r"F:\Business Dropbox\Tran Vinh\03_Workspace & Tools\Dev & Scripting\Z-Station_Studio\sfx-settings-sync.json"
PROJECT_NAME = "_KHO_TAI_NGUYEN_TONG_HOP"

def connect_resolve():
    resolve = bmd.scriptapp("Resolve")
    if not resolve:
        print("[!] DaVinci Resolve chưa khởi động hoặc chưa mở giao diện.")
        return None
    return resolve

def load_virtual_folders():
    with open(SYNC_JSON_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data.get("VirtualFolders", [])

def build_tree(vfs):
    by_id = {vf["Id"]: vf for vf in vfs}
    children_map = {}
    roots = []
    for vf in vfs:
        pid = vf.get("ParentId")
        if not pid or pid not in by_id:
            roots.append(vf)
        else:
            children_map.setdefault(pid, []).append(vf)
    return roots, children_map

def find_subfolder(parent_folder, name):
    subfolders = parent_folder.GetSubFolderList()
    if subfolders:
        for sub in subfolders:
            if sub.GetName() == name:
                return sub
    return None

def is_local_file(filepath):
    if not os.path.exists(filepath):
        return False
    attrs = ctypes.windll.kernel32.GetFileAttributesW(filepath)
    if attrs == -1:
        return False
    if (attrs & FILE_ATTRIBUTE_OFFLINE) or (attrs & FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS):
        return False
    return True

def sync_folders(in_current_project=False):
    resolve = connect_resolve()
    if not resolve:
        return

    pm = resolve.GetProjectManager()
    
    if in_current_project:
        project = pm.GetCurrentProject()
        print(f"[*] Đang đồng bộ vào Project hiện tại: {project.GetName()}")
    else:
        cur = pm.GetCurrentProject()
        if cur and cur.GetName() != PROJECT_NAME:
            pm.SaveProject()
        
        project = pm.LoadProject(PROJECT_NAME)
        if not project:
            print(f"[*] Đang tạo project kho tài nguyên mới: {PROJECT_NAME}...")
            project = pm.CreateProject(PROJECT_NAME)
        else:
            print(f"[*] Đang mở project kho tài nguyên: {PROJECT_NAME}")

    if not project:
        print("[ERROR] Không thể mở hoặc tạo project trong DaVinci Resolve.")
        return

    media_pool = project.GetMediaPool()
    root_folder = media_pool.GetRootFolder()

    # Thư mục gốc chứa toàn bộ kho
    master_bin_name = "00_Kho_Tai_Nguyen_Studio"
    master_bin = find_subfolder(root_folder, master_bin_name)
    if not master_bin:
        master_bin = media_pool.AddSubFolder(root_folder, master_bin_name)
    
    media_pool.SetCurrentFolder(master_bin)

    vfs = load_virtual_folders()
    roots, children_map = build_tree(vfs)

    total_folders = len(vfs)
    folder_scanned = [0]
    new_folders_created = [0]
    new_files_imported = [0]
    already_existing_files = [0]
    online_only_files_count = [0]
    new_items_summary = []

    def process_node(node, parent_resolve_folder):
        name = node.get("Name", "Untitled")
        folder_scanned[0] += 1

        # Kiểm tra folder đã tồn tại chưa
        cur_folder = find_subfolder(parent_resolve_folder, name)
        is_new_folder = False
        if not cur_folder:
            cur_folder = media_pool.AddSubFolder(parent_resolve_folder, name)
            is_new_folder = True
            new_folders_created[0] += 1
            new_items_summary.append(f"[Thư mục mới] {name}")
        
        if not cur_folder:
            print(f"[!] Không thể tạo bin: {name}")
            return

        # Lấy danh sách các file/clip ĐÃ CÓ trong bin này để không import lại
        existing_clips = cur_folder.GetClipList() or []
        existing_identifiers = set()
        for c in existing_clips:
            existing_identifiers.add(c.GetName().lower())
            p = c.GetClipProperty("File Path")
            if p:
                existing_identifiers.add(os.path.normpath(str(p)).lower())

        # Lọc các file cần import
        raw_files = node.get("Files", [])
        files_to_import = []
        for f in raw_files:
            if not is_local_file(f):
                online_only_files_count[0] += 1
                continue
            
            f_norm = os.path.normpath(f).lower()
            f_base = os.path.basename(f).lower()
            if f_norm in existing_identifiers or f_base in existing_identifiers:
                already_existing_files[0] += 1
            else:
                files_to_import.append(f)

        # Chỉ import các file MỚI
        if files_to_import:
            media_pool.SetCurrentFolder(cur_folder)
            batch_size = 50
            for i in range(0, len(files_to_import), batch_size):
                batch = files_to_import[i:i + batch_size]
                imported = media_pool.ImportMedia(batch)
                if imported:
                    new_files_imported[0] += len(imported)
            print(f"  + [{folder_scanned[0]}/{total_folders}] {name}: đã nạp thêm {len(files_to_import)} file mới")
            new_items_summary.append(f"  └─ {name}: +{len(files_to_import)} file")

        # Đệ quy thư mục con
        for child in children_map.get(node["Id"], []):
            process_node(child, cur_folder)

    print("\n--- BẮT ĐẦU QUÉT & ĐỒNG BỘ THÔNG MINH (CHỈ CẬP NHẬT MỤC MỚI) ---")
    start_time = time.time()
    for root_node in roots:
        process_node(root_node, master_bin)

    elapsed = time.time() - start_time
    print("\n" + "="*60)
    print("HOÀN TẤT KIỂM TRA & ĐỒNG BỘ!")
    print(f"- Tổng số thư mục đã duyệt: {folder_scanned[0]}")
    print(f"- Thư mục mới tạo thêm: {new_folders_created[0]}")
    print(f"- File mới import thêm: {new_files_imported[0]}")
    print(f"- File cũ đã có sẵn (bỏ qua): {already_existing_files[0]}")
    if online_only_files_count[0] > 0:
        print(f"- File trên Dropbox Cloud (Online-Only): {online_only_files_count[0]}")
    print(f"- Thời gian hoàn tất: {elapsed:.1f} giây")
    print("="*60)

    if new_folders_created[0] == 0 and new_files_imported[0] == 0:
        print("\n=> TẤT CẢ DỮ LIỆU ĐÃ Ở TRẠNG THÁI MỚI NHẤT, KHÔNG CÓ GÌ CẦN UPDATE!")
    else:
        print("\n=> CÁC MỤC MỚI ĐÃ ĐƯỢC CẬP NHẬT:")
        for item in new_items_summary[:15]:
            print("  ", item)
        if len(new_items_summary) > 15:
            print(f"   ... và {len(new_items_summary) - 15} mục khác.")
        print("\nHƯỚNG DẪN CẬP NHẬT VÀO POWER BINS:")
        print("1. Nếu là thư mục mới: Bạn chỉ cần kéo thư mục mới đó thả vào Power Bins.")
        print("2. Hoặc bạn có thể kéo lại cả thư mục '00_Kho_Tai_Nguyen_Studio' vào Power Bins, Resolve sẽ tự động gộp phần mới.")

if __name__ == "__main__":
    use_current = "--current" in sys.argv
    sync_folders(in_current_project=use_current)
