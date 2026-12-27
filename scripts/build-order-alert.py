#!/usr/bin/env python3
"""Build the self-contained Supabase order-alert function.

The Edge Function cannot rely on the browser's time-format.js or on filesystem
font assets. This script injects the shared formatter and the renamed, hint-free
WOFF into a single source file so both browser and invoice use the same logic.
The font retains every glyph and character mapping from the original asset; only
non-rendering hint data is removed.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / "scripts/order-alert/template.ts"
FONT = ROOT / "scripts/order-alert/SweetStationInvoice-Regular.woff"
TIME_FORMAT = ROOT / "time-format.js"
FONT_LICENSE = ROOT / "supabase/functions/order-alert/FONT-LICENSE.txt"
OUTPUT = ROOT / "supabase/functions/order-alert/index.ts"
HANDLER_OUTPUT = ROOT / "supabase/functions/order-alert/handler.ts"
HANDLER_EXPORTS = (
    "export { handleRequest, makeInvoice, validOrder, pdfVisualText, "
    "formatTime, formatDateTime, formatAppointment, decodeFont };\n"
)


def handler_build(source: str) -> str:
    """Return the same implementation without either server/test entry point."""
    serve_start = source.index('if (typeof Deno !== "undefined"')
    return source[:serve_start] + HANDLER_EXPORTS


def build() -> str:
    template = TEMPLATE.read_text(encoding="utf-8")
    time_source = TIME_FORMAT.read_text(encoding="utf-8").rstrip() + "\n"
    license_source = "\n".join(
        "// " + line.rstrip() if line.rstrip() else "//"
        for line in FONT_LICENSE.read_text(encoding="utf-8").splitlines()
    )
    font_bytes = FONT.read_bytes()
    encoded = base64.b64encode(font_bytes).decode("ascii")
    chunks = [encoded[i : i + 120] for i in range(0, len(encoded), 120)]
    font_source = "const FONT_BASE64 = [\n" + ",\n".join(
        f'  "{chunk}"' for chunk in chunks
    ) + "\n].join(\"\");"
    source = template.replace('const FONT_BASE64 = "__FONT_BASE64__";', font_source)
    source = source.replace("__TIME_FORMAT_SOURCE__", time_source)
    source = source.replace("__FONT_LICENSE__", license_source)
    if any(marker in source for marker in ("__FONT_BASE64__", "__TIME_FORMAT_SOURCE__", "__FONT_LICENSE__")):
        raise RuntimeError("An order-alert template placeholder was not replaced")
    digest = hashlib.sha256(font_bytes).hexdigest()
    source = source.replace(
        "// Sweet Station Invoice: modified IBM Plex Sans Arabic WOFF (SIL OFL 1.1).",
        f"// Sweet Station Invoice: modified IBM Plex Sans Arabic WOFF (SIL OFL 1.1).\n// Font SHA-256: {digest}",
    )
    return source


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="fail if the generated file is stale")
    args = parser.parse_args()
    source = build()
    handler_source = handler_build(source)
    if args.check:
        if (
            not OUTPUT.exists()
            or OUTPUT.read_text(encoding="utf-8") != source
            or not HANDLER_OUTPUT.exists()
            or HANDLER_OUTPUT.read_text(encoding="utf-8") != handler_source
        ):
            raise SystemExit(
                "order-alert generated files are stale; run scripts/build-order-alert.py"
            )
        print("order-alert/index.ts and handler.ts are up to date")
        return
    OUTPUT.write_text(source, encoding="utf-8")
    HANDLER_OUTPUT.write_text(handler_source, encoding="utf-8")
    print(f"wrote {OUTPUT.relative_to(ROOT)} ({len(source.encode('utf-8'))} bytes)")
    print(
        f"wrote {HANDLER_OUTPUT.relative_to(ROOT)} "
        f"({len(handler_source.encode('utf-8'))} bytes)"
    )


if __name__ == "__main__":
    main()
