"""DOCX → TXT/HTML/Markdown; TXT/Markdown/HTML/RTF → DOCX/PDF (F04)."""
from __future__ import annotations

import datetime as _dt
import functools
import re
import shutil
from pathlib import Path

from .base import ConvertError, Ctx, out, run_cmd, soffice_convert
from ..core.formats import read_text_any


def _pandoc() -> str:
    p = shutil.which("pandoc")
    if not p:
        raise ConvertError("E_ENGINE_MISSING", "Chưa cài Pandoc", "Cài Pandoc để dùng tuyến văn bản")
    return p


@functools.lru_cache(maxsize=8)
def _pandoc_version_of(path: str) -> tuple[int, ...]:
    r = run_cmd([path, "--version"], timeout=60)
    m = re.search(r"pandoc(?:\.exe)?\s+(\d+(?:\.\d+)*)", (r.stdout or b"").decode("utf-8", "ignore"))
    return tuple(int(x) for x in m.group(1).split(".")) if m else ()


def pandoc_version() -> tuple[int, ...]:
    """Phiên bản Pandoc trên máy, vd (2, 9, 2, 1). Ubuntu 22.04 cài sẵn Pandoc 2.9 (BUG-1470): thiếu nhiều tuỳ chọn của
    Pandoc 3 (--split-level, --embed-resources, gfm+footnotes) nên phải chọn tuỳ chọn theo phiên bản. () = không đọc được."""
    return _pandoc_version_of(_pandoc())


def pandoc_at_least(*v: int) -> bool:
    cur = pandoc_version()
    return not cur or cur >= v      # không đọc được phiên bản: giả định bản mới như trước


_GFM_NO_FOOTNOTES: set[str] = set()   # đường dẫn pandoc đã từ chối gfm+footnotes (khỏi thử lại mỗi tệp)


def _pandoc_run(args: list[str], cwd: Path | None = None, timeout: int = 600):
    r = run_cmd([_pandoc(), *args], timeout=timeout, cwd=str(cwd) if cwd else None)
    if r.returncode != 0:
        raise pandoc_error(r.stderr.decode("utf-8", "ignore"))
    for line in r.stderr.decode("utf-8", "ignore").splitlines():
        if "[WARNING]" in line:
            msg = line.replace("[WARNING]", "").strip()
            if "Could not fetch resource" in msg:
                msg = "Không lấy được tài nguyên: " + msg.split("resource", 1)[-1].strip()
            return_msg = msg[:200]
            yield return_msg


def pandoc_error(stderr: str) -> ConvertError:
    """Lỗi Pandoc cho người dùng bằng tiếng Việt; stderr tiếng Anh của Pandoc chỉ vào nhật ký chẩn đoán."""
    raw = (stderr or "").strip()
    if re.search(r"Unknown option|extension \S+ is not supported|Unknown (input|output) format|Unknown extension", raw, re.I):
        return ConvertError("E_ENGINE_VERSION", "Pandoc trên máy chưa hỗ trợ tuyến chuyển đổi này",
                            "Cập nhật Pandoc lên bản mới (khuyên dùng 3.x) rồi chạy lại", detail=raw[-400:])
    return ConvertError("E_CONVERT", "Pandoc không chuyển được tệp này",
                        "Mở tệp nguồn kiểm tra nội dung, hoặc xuất nhật ký để xem chi tiết", detail=raw[-400:])


def _collect(gen, ctx: Ctx, kind="conversion"):
    for w in gen:
        ctx.warn(w, kind=kind)


def front_matter(src: Path, extra: dict | None = None) -> str:
    meta = {"source": src.name, "converted_at": _dt.datetime.now().isoformat(timespec="seconds"),
            "generator": "TAKI CONVERTER"}
    meta.update(extra or {})
    lines = ["---"] + [f'{k}: "{str(v)}"' for k, v in meta.items()] + ["---", ""]
    return "\n".join(lines)


def docx_to_text(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    target = opts.get("_target", "md")
    assets_mode = opts.get("assets", "separate")   # separate | embed | none
    dst = out_dir / f"{src.stem}.{target}"
    args = ["-f", "docx", str(src), "-o", str(dst), "--wrap=none"]
    produced = [dst]
    if target == "md":
        # footnotes cho gfm chỉ có ở Pandoc mới; Pandoc 2.9 báo "The extension footnotes is not supported for gfm" (BUG-1470)
        args += ["-t", "gfm+pipe_tables" if _pandoc() in _GFM_NO_FOOTNOTES else "gfm+footnotes+pipe_tables"]
    elif target == "html":
        args += ["-t", "html5", "-s", "--metadata", f"title={src.stem}"]
    else:
        args += ["-t", "plain"]
    assets = out_dir / f"{src.stem}_assets"
    if target in ("md", "html") and assets_mode != "none":
        if target == "html" and assets_mode == "embed":
            args += ["--embed-resources" if pandoc_at_least(2, 19) else "--self-contained"]
        else:
            args += [f"--extract-media={assets.name}"]
    try:
        _collect(_pandoc_run(args, cwd=out_dir), ctx)
    except ConvertError as e:
        # stderr gốc của Pandoc nằm ở e.detail (thông điệp cho người dùng là tiếng Việt — BUG-1475)
        if target != "md" or "footnotes is not supported" not in f"{e.detail} {e.message}":
            raise
        _GFM_NO_FOOTNOTES.add(_pandoc())
        args[args.index("gfm+footnotes+pipe_tables")] = "gfm+pipe_tables"
        _collect(_pandoc_run(args, cwd=out_dir), ctx)
        ctx.warn("Pandoc trên máy chưa hỗ trợ chú thích cuối trang cho Markdown GitHub — chú thích được giữ ở dạng HTML. "
                 "Cập nhật Pandoc 3 để có chú thích dạng [^1]", kind="engine", severity="info")
    if target == "md" and opts.get("source_header", True):
        dst.write_text(front_matter(src) + dst.read_text("utf-8"), "utf-8")
    if assets.exists():
        # pandoc tạo assets/media/...; giữ nguyên cấu trúc
        produced.append(assets)
    if target == "txt":
        ctx.warn("TXT không giữ định dạng, bảng chuyển thành văn bản căn cột", kind="layout", severity="info")
    return [out(p, "dir" if p.is_dir() else target) for p in produced]


def sanitize_html(html: str, base: Path, allow_local_images: bool, ctx: Ctx) -> str:
    """Hiển thị HTML trong môi trường hạn chế: bỏ script, iframe, handler, tài nguyên mạng."""
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, "lxml")
    removed = 0
    for tag in soup(["script", "iframe", "object", "embed", "frame", "frameset", "applet", "base", "meta"]):
        if tag.name == "meta" and tag.get("charset"):
            continue
        tag.decompose()
        removed += 1
    for t in soup.find_all(True):
        for attr in list(t.attrs):
            if attr.lower().startswith("on") or (attr in ("href", "src") and str(t.get(attr, "")).strip().lower()
                                                 .startswith("javascript:")):
                del t[attr]
                removed += 1
    remote = 0
    for img in soup.find_all("img"):
        src = img.get("src", "")
        if re.match(r"^(https?:)?//", src):
            img.replace_with(soup.new_string(f"[ảnh ngoài: {img.get('alt') or src}]"))
            remote += 1
        elif src.startswith("data:"):
            continue
        elif not allow_local_images:
            img.decompose()
        else:
            p = (base / src).resolve()
            if not p.exists():
                ctx.warn(f"Không thấy ảnh cục bộ: {src}", kind="image")
    for link in soup.find_all("link"):
        if re.match(r"^(https?:)?//", link.get("href", "")):
            link.decompose()
            remote += 1
    if removed:
        ctx.warn(f"Đã loại {removed} thành phần thực thi (script/handler) khỏi HTML", kind="security", severity="info")
    if remote:
        ctx.warn(f"Bỏ qua {remote} tài nguyên mạng (xử lý offline)", kind="offline", severity="info")
    return str(soup)


def _txt_to_docx(src: Path, dst: Path, opts: dict):
    from docx import Document
    from docx.shared import Pt
    text, enc = read_text_any(src, opts.get("encoding", "auto"))
    d = Document()
    st = d.styles["Normal"]
    st.font.name = opts.get("font") or "Times New Roman"
    st.font.size = Pt(float(opts.get("font_size") or 12))
    for para in re.split(r"\r?\n", text):
        if para.strip() == "\f":
            d.add_page_break()
        else:
            d.add_paragraph(para)
    d.save(str(dst))
    return enc


def text_to_docx(inputs, out_dir: Path, opts: dict, ctx: Ctx, final_name: str | None = None):
    src = Path(inputs[0])
    fmt = opts.get("_src_format") or src.suffix.lower().lstrip(".")
    dst = out_dir / (final_name or f"{src.stem}.docx")
    if fmt == "rtf" or fmt in ("doc", "odt"):
        p = soffice_convert(src, out_dir if not final_name else ctx.tmp(), "docx:MS Word 2007 XML")
        if p != dst:
            shutil.move(str(p), dst)
        return [out(dst, "docx")]
    if fmt == "txt":
        enc = _txt_to_docx(src, dst, opts)
        ctx.warn(f"Đọc văn bản với mã hóa {enc}", kind="encoding", severity="info")
        return [out(dst, "docx")]
    args = []
    work_src = src
    if fmt == "html":
        raw, enc = read_text_any(src, opts.get("encoding", "auto"))
        clean = sanitize_html(raw, src.parent, opts.get("local_images", True), ctx)
        work_src = ctx.tmp(".html")
        work_src.write_text(clean, "utf-8")
        args += ["-f", "html"]
    else:
        raw, enc = read_text_any(src, opts.get("encoding", "auto"))
        if enc not in ("utf-8", "utf-8-sig", "ascii"):
            work_src = ctx.tmp(".md")
            work_src.write_text(raw, "utf-8")
        args += ["-f", "markdown+pipe_tables+footnotes+yaml_metadata_block"]
    args += [str(work_src), "-o", str(dst), f"--resource-path={src.parent}"]
    if opts.get("toc"):
        args += ["--toc", "--metadata", "toc-title=Mục lục"]
    if opts.get("heading_shift"):
        args += [f"--shift-heading-level-by={int(opts['heading_shift'])}"]
    tpl = opts.get("template")
    if tpl and Path(tpl).exists():
        args += [f"--reference-doc={tpl}"]
    elif tpl:
        ctx.warn(f"Không thấy mẫu thiết kế {tpl} — dùng mẫu mặc định", kind="template")
    _collect(_pandoc_run(args, cwd=src.parent), ctx)
    from .office import _apply_docx_page
    if any(opts.get(k) for k in ("paper", "orientation", "margin_mm")):
        p2 = _apply_docx_page(dst, opts, ctx)
        shutil.move(str(p2), dst)
    return [out(dst, "docx")]


def text_to_pdf(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    src = Path(inputs[0])
    tmp = ctx.tmp()
    docx = text_to_docx(inputs, tmp, opts, ctx)[0]["path"]
    pdf = soffice_convert(Path(docx), out_dir, "pdf")
    return [out(pdf, "pdf")]
