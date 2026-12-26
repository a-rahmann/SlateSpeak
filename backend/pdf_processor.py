"""PDF-to-image rendering and lighting normalization for handwritten notes."""

from __future__ import annotations

import base64
import cv2
import fitz  # PyMuPDF
import numpy as np


def render_and_clean_pdf(pdf_bytes: bytes, max_pages: int = 30) -> list[dict]:
    """Render each PDF page to a contrast-normalized PNG and return base64 payloads."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    pages: list[dict] = []

    for idx in range(min(len(doc), max_pages)):
        page = doc[idx]
        # 2x zoom (~144 DPI) balances handwriting clarity and payload size
        pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))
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
        enhanced = cv2.cvtColor(cv2.merge((cl, a_channel, b_channel)), cv2.COLOR_LAB2BGR)

        ok, encoded = cv2.imencode(".png", enhanced)
        if not ok:
            continue

        pages.append(
            {
                "page_number": idx + 1,
                "width": pix.width,
                "height": pix.height,
                "image_base64": base64.b64encode(encoded.tobytes()).decode("ascii"),
            }
        )

    return pages
