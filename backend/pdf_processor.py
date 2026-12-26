"""PDF-to-image rendering, lighting normalization, and textbook figure cropping."""

from __future__ import annotations

import base64
import cv2
import fitz  # PyMuPDF
import numpy as np


def get_pdf_page_count(pdf_bytes: bytes, max_pages: int = 30) -> int:
    """Return the number of pages in the PDF, capped at max_pages."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    return min(len(doc), max_pages)


def _pix_to_clahe_bgr(pix: fitz.Pixmap) -> np.ndarray:
    """Convert a PyMuPDF Pixmap to a CLAHE lighting-normalized BGR image."""
    img_array = np.frombuffer(pix.samples, dtype=np.uint8).reshape(
        pix.height, pix.width, pix.n
    )

    if pix.n == 4:
        bgr = cv2.cvtColor(img_array, cv2.COLOR_RGBA2BGR)
    elif pix.n == 1:
        bgr = cv2.cvtColor(img_array, cv2.COLOR_GRAY2BGR)
    else:
        bgr = cv2.cvtColor(img_array, cv2.COLOR_RGB2BGR)

    # Normalize uneven phone-scan lighting using CLAHE on luminance channel
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l_channel, a_channel, b_channel = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    cl = clahe.apply(l_channel)
    return cv2.cvtColor(cv2.merge((cl, a_channel, b_channel)), cv2.COLOR_LAB2BGR)


def _encode_png_base64(bgr: np.ndarray) -> str | None:
    ok, encoded = cv2.imencode(".png", bgr)
    if not ok:
        return None
    return base64.b64encode(encoded.tobytes()).decode("ascii")


def crop_figure_from_base64(
    image_base64: str,
    bbox: list[int] | tuple[int, int, int, int],
    padding: int = 10,
) -> str | None:
    """Crop a figure from a base64 PNG using normalized [ymin, xmin, ymax, xmax] (0-1000)."""
    if len(bbox) != 4:
        return None

    raw = base64.b64decode(image_base64)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return None

    h, w = img.shape[:2]
    ymin, xmin, ymax, xmax = bbox
    y1 = max(0, int((ymin / 1000.0) * h) - padding)
    x1 = max(0, int((xmin / 1000.0) * w) - padding)
    y2 = min(h, int((ymax / 1000.0) * h) + padding)
    x2 = min(w, int((xmax / 1000.0) * w) + padding)

    if x2 - x1 < 24 or y2 - y1 < 24:
        return None

    cropped = img[y1:y2, x1:x2]
    return _encode_png_base64(cropped)


def _extract_embedded_figures(
    enhanced_bgr: np.ndarray,
    page: fitz.Page,
    page_number: int,
    zoom: float = 2.0,
) -> list[dict]:
    """Extract embedded image regions from a PDF page and crop them from the cleaned image."""
    h, w = enhanced_bgr.shape[:2]
    figures: list[dict] = []
    seen_rects: list[tuple[int, int, int, int]] = []

    for img_info in page.get_images(full=True):
        xref = img_info[0]
        for rect in page.get_image_rects(xref):
            x1 = max(0, int(rect.x0 * zoom))
            y1 = max(0, int(rect.y0 * zoom))
            x2 = min(w, int(rect.x1 * zoom))
            y2 = min(h, int(rect.y1 * zoom))

            # Skip tiny icons, bullets, or full-page background scans
            box_w, box_h = x2 - x1, y2 - y1
            if box_w < 70 or box_h < 70:
                continue
            if box_w > w * 0.92 and box_h > h * 0.92:
                continue

            if (x1, y1, x2, y2) in seen_rects:
                continue
            seen_rects.append((x1, y1, x2, y2))

            crop = enhanced_bgr[y1:y2, x1:x2]
            b64 = _encode_png_base64(crop)
            if not b64:
                continue

            fig_idx = len(figures) + 1
            figures.append(
                {
                    "id": f"fig-p{page_number}-{fig_idx}",
                    "page_number": page_number,
                    "label": f"Page {page_number} Figure {fig_idx}",
                    "bbox": [
                        int((y1 / h) * 1000),
                        int((x1 / w) * 1000),
                        int((y2 / h) * 1000),
                        int((x2 / w) * 1000),
                    ],
                    "image_base64": b64,
                }
            )

    return figures


def render_and_clean_pdf(
    pdf_bytes: bytes,
    start_page: int = 0,
    end_page: int | None = None,
    max_pages: int = 30,
) -> list[dict]:
    """Render a range of PDF pages to contrast-normalized PNGs with extracted text & figures."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    total = min(len(doc), max_pages)
    stop = total if end_page is None else min(end_page, total)
    pages: list[dict] = []
    zoom = 2.0

    for idx in range(max(0, start_page), stop):
        page = doc[idx]
        # 2x zoom (~144 DPI) balances handwriting clarity and payload size
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        enhanced = _pix_to_clahe_bgr(pix)
        encoded_b64 = _encode_png_base64(enhanced)
        if not encoded_b64:
            continue

        page_number = idx + 1
        embedded_figures = _extract_embedded_figures(
            enhanced, page, page_number=page_number, zoom=zoom
        )

        pages.append(
            {
                "page_number": page_number,
                "width": pix.width,
                "height": pix.height,
                "image_base64": encoded_b64,
                "text": page.get_text("text").strip(),
                "embedded_figures": embedded_figures,
            }
        )

    return pages
