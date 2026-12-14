"""PDF → PDF/A (tạo) và kiểm định profile (xác thực) — báo cáo tách biệt (F16)."""
from __future__ import annotations

import re
import shutil
from pathlib import Path

from .base import ConvertError, Ctx, open_pdf, out, run_cmd

PROFILES = {"PDF/A-1b": (1, "B"), "PDF/A-2b": (2, "B"), "PDF/A-3b": (3, "B"), "PDF/A-2u": (2, "U")}


def _icc_profile() -> str | None:
    from ..core.engines import gs_path
    cands = ["/usr/share/color/icc/ghostscript/default_rgb.icc", "/usr/share/color/icc/ghostscript/srgb.icc",
             "/usr/share/color/icc/sRGB.icc", "/opt/homebrew/share/ghostscript/iccprofiles/default_rgb.icc",
             "/usr/local/share/ghostscript/iccprofiles/default_rgb.icc"]
    gs = gs_path()
    if gs:
        root = Path(gs).resolve().parent.parent
        cands += [str(p) for p in root.glob("**/iccprofiles/default_rgb.icc")][:1]
    for c in cands:
        if Path(c).exists():
            return c
    return None


def to_pdfa(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    from ..core.engines import gs_path
    src = Path(inputs[0])
    profile = opts.get("profile", "PDF/A-2b")
    if profile not in PROFILES:
        raise ConvertError("E_OPTIONS", f"Profile không hỗ trợ: {profile}")
    part, conf = PROFILES[profile]
    gs = gs_path()
    if not gs:
        raise ConvertError("E_ENGINE_MISSING", "Cần Ghostscript để tạo PDF/A", "Cài Ghostscript")
    icc = _icc_profile()
    if not icc:
        raise ConvertError("E_ICC", "Không tìm thấy hồ sơ màu ICC sRGB", "Cài gói ICC của Ghostscript")
    work = ctx.tmp()
    defps = work / "PDFA_def.ps"
    title = opts.get("title") or src.stem
    title_hex = "FEFF" + title.encode("utf-16-be").hex().upper()
    icc = icc.replace("\\", "/")
    defps.write_text(
        "%!\n"
        f"/ICCProfile ({icc}) def\n"
        f"[ /Title <{title_hex}> /DOCINFO pdfmark\n"
        "[/_objdef {icc_PDFA} /type /stream /OBJ pdfmark\n"
        "[{icc_PDFA} <</N 3>> /PUT pdfmark\n"
        "[{icc_PDFA} ICCProfile (r) file /PUT pdfmark\n"
        "[/_objdef {OutputIntent_PDFA} /type /dict /OBJ pdfmark\n"
        "[{OutputIntent_PDFA} <</Type /OutputIntent /S /GTS_PDFA1 /DestOutputProfile {icc_PDFA} "
        "/OutputConditionIdentifier (sRGB)>> /PUT pdfmark\n"
        "[{Catalog} <</OutputIntents [ {OutputIntent_PDFA} ]>> /PUT pdfmark\n", "utf-8")
    dst = out_dir / f"{src.stem}.pdf"
    pw = ctx.password_for(src)
    cmd = [gs, f"-dPDFA={part}", "-dBATCH", "-dNOPAUSE", "-dQUIET", "-dNOOUTERSAVE", "-dPDFACompatibilityPolicy=1",
           "-sColorConversionStrategy=RGB", "-sProcessColorModel=DeviceRGB", "-sDEVICE=pdfwrite",
           f"--permit-file-read={icc}", f"-sOutputFile={dst}"]
    if pw:
        cmd.append(f"-sPDFPassword={pw}")
    cmd += [str(defps), str(src)]
    r = run_cmd(cmd, timeout=900)
    if r.returncode != 0 or not dst.exists():
        raise ConvertError("E_PDFA_CREATE", "Không tạo được PDF/A: " + r.stderr.decode("utf-8", "ignore")[-300:])
    rep = validate(dst, profile)
    if not rep["passed"]:
        ctx.warn(f"Đã TẠO tệp nhưng KIỂM ĐỊNH {profile} không đạt: " + "; ".join(
            i["label"] for i in rep["items"] if not i["ok"]), kind="pdfa_validation", severity="warning")
    elif not rep["independent"]:
        ctx.warn("Kiểm định PDF/A bằng bộ kiểm nội bộ — chưa có veraPDF để xác thực độc lập",
                 kind="pdfa_validation", severity="info")
    return [out(dst, "pdf", pdfa_created=True, pdfa_profile=profile, validation=rep)]


def validate(path: Path, profile: str = "PDF/A-2b") -> dict:
    """Ưu tiên veraPDF (độc lập); nếu không có, dùng bộ kiểm nội bộ theo các điều kiện chính."""
    from ..core.engines import verapdf_path
    vp = verapdf_path()   # không dùng detect_engines(): nó import pdf2docx/OpenCV trong worker (BUG-1468)
    part, conf = PROFILES.get(profile, (2, "B"))
    if vp:
        flavour = f"{part}{conf.lower()}"
        r = run_cmd([vp, "--flavour", flavour, "--format", "text", str(path)], timeout=600)
        txt = r.stdout.decode("utf-8", "ignore")
        passed = "PASS" in txt.upper() and "FAIL" not in txt.upper()
        return {"profile": profile, "validator": "veraPDF", "independent": True, "passed": passed,
                "items": [{"label": "veraPDF", "ok": passed, "detail": txt[-800:]}]}
    import pymupdf
    items = []

    def add(label, ok, detail=""):
        items.append({"label": label, "ok": bool(ok), "detail": detail})

    try:
        doc = pymupdf.open(str(path))
    except Exception as e:  # noqa: BLE001
        return {"profile": profile, "validator": "nội bộ", "independent": False, "passed": False,
                "items": [{"label": "Mở tệp", "ok": False, "detail": str(e)}]}
    add("Không mã hóa", not doc.is_encrypted)
    xmp = doc.get_xml_metadata() or ""
    m_part = re.search(r"pdfaid:part(?:>|=[\"'])\s*(\d)", xmp)
    m_conf = re.search(r"pdfaid:conformance(?:>|=[\"'])\s*([ABU])", xmp)
    add("XMP có khai báo pdfaid", bool(m_part), f"part={m_part.group(1) if m_part else '-'}")
    add(f"Đúng phần PDF/A-{part}", bool(m_part and int(m_part.group(1)) == part))
    add(f"Đúng mức tuân thủ {conf}", bool(m_conf and m_conf.group(1) == conf),
        f"conformance={m_conf.group(1) if m_conf else '-'}")
    cat = doc.pdf_catalog()
    oi = doc.xref_get_key(cat, "OutputIntents")
    add("Có OutputIntent (hồ sơ màu)", oi[0] in ("array", "xref") and "DestOutputProfile" in
        (doc.xref_object(int(oi[1].strip("[] ").split()[0])) if oi[0] == "array" and oi[1].strip("[] ") else
         doc.xref_object(int(oi[1].split()[0])) if oi[0] == "xref" else ""))
    not_embedded = set()
    for p in doc:
        for f in p.get_fonts(full=True):
            if f[1] in ("n/a", ""):
                not_embedded.add(f[3])
    add("Tất cả font được nhúng", not not_embedded, ", ".join(sorted(not_embedded))[:200])
    names = doc.xref_get_key(cat, "Names")
    js = "JavaScript" in (doc.xref_object(int(names[1].split()[0])) if names[0] == "xref" else names[1] or "")
    add("Không có JavaScript", not js)
    if part < 3:
        add("Không có tệp nhúng (chỉ A-3 cho phép)", doc.embfile_count() == 0)
    if part == 1:
        transp = False
        for x in range(1, min(doc.xref_length(), 20000)):
            try:
                o = doc.xref_object(x, compressed=False)
            except Exception:  # noqa: BLE001
                continue
            if "/SMask" in o and "/SMask /None" not in o or re.search(r"/(CA|ca) 0\.\d", o):
                transp = True
                break
        add("Không dùng trong suốt (PDF/A-1)", not transp)
    hdr = path.open("rb").read(16).decode("latin-1", "ignore")
    ver = re.search(r"%PDF-(\d\.\d)", hdr)
    add("Phiên bản PDF phù hợp", bool(ver and (part > 1 or float(ver.group(1)) <= 1.4)), ver.group(0) if ver else "")
    doc.close()
    return {"profile": profile, "validator": "nội bộ (TAKI)", "independent": False,
            "passed": all(i["ok"] for i in items), "items": items}


def validate_op(inputs, out_dir: Path, opts: dict, ctx: Ctx):
    """Chỉ kiểm định, xuất báo cáo JSON."""
    import json
    src = Path(inputs[0])
    rep = validate(src, opts.get("profile", "PDF/A-2b"))
    dst = out_dir / f"{src.stem}_pdfa-bao-cao.json"
    dst.write_text(json.dumps(rep, ensure_ascii=False, indent=2), "utf-8")
    if not rep["passed"]:
        ctx.warn("Không đạt: " + "; ".join(i["label"] for i in rep["items"] if not i["ok"]), kind="pdfa_validation")
    return [out(dst, "json", validation=rep)]
