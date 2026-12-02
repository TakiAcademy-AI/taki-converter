"""Sinh docs/MA_TRAN_NANG_LUC.md từ registry tuyến (chạy lại trên từng hệ để cập nhật cột tương ứng)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import taki_converter  # noqa: E402,F401
from taki_converter.core.capability import capabilities  # noqa: E402
from taki_converter.core.config import platform_key, system_info  # noqa: E402
from taki_converter.core.engines import detect_engines  # noqa: E402

STATUS_VI = {"ready": "Sẵn sàng", "needs_component": "Cần thành phần", "unverified": "Chưa xác minh", "unavailable": "Không khả dụng"}
pk = platform_key()
lines = ["# Ma trận năng lực", "", f"Sinh tự động bởi `scripts/gen_capability_matrix.py` trên **{pk}** ({system_info()['os']}).", "",
         "Cột Linux phản ánh lần chạy thực tế; cột Windows/macOS ghi **Chưa xác minh** cho đến khi bộ test chạy trên hệ đó (CI `.github/workflows/ci.yml`).", "",
         "## Engine phát hiện được", "", "| Engine | Có | Phiên bản |", "|---|---|---|"]
for e in detect_engines().values():
    lines.append(f"| {e['label']} | {'✅' if e['available'] else '❌'} | {e['version'] or ''} |")
lines += ["", "## Tuyến xử lý", "", "| Mã tuyến | Tên | Nguồn → Đích | Engine bắt buộc | Mức trung thực | Linux | Windows | macOS | Ghi chú |",
          "|---|---|---|---|---|---|---|---|---|"]
for c in capabilities():
    cur = STATUS_VI[c["status"]]
    cols = {"linux": "—", "windows": "Chưa xác minh", "macos": "Chưa xác minh"}
    cols[pk] = cur
    notes = "; ".join(c.get("notes") or [])
    lines.append(f"| `{c['id']}` | {c['label']} | {', '.join(s.upper() for s in c['sources'])} → {c['target'].upper()} | "
                 f"{', '.join(c.get('engines', []))}{(' (+' + ', '.join(c.get('optional_engines', [])) + ')') if c.get('optional_engines') else ''} | "
                 f"{c.get('fidelity', '')} | {cols['linux']} | {cols['windows']} | {cols['macos']} | {notes} |")
Path(__file__).resolve().parents[1].joinpath("docs", "MA_TRAN_NANG_LUC.md").write_text("\n".join(lines) + "\n", "utf-8")
print("Đã ghi docs/MA_TRAN_NANG_LUC.md")
