#!/usr/bin/env python3
import io
import os
import sys
from PIL import Image, ImageEnhance


def is_termux():
    return "TERMUX_VERSION" in os.environ or "/data/data/com.termux" in os.environ.get("PREFIX", "")


def pick_file():
    # On Zorin OS / Linux desktop, open a graphical file picker window
    if not is_termux():
        try:
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            root.withdraw()
            root.attributes("-topmost", True)
            file_path = filedialog.askopenfilename(
                title="Select an image file",
                filetypes=[
                    ("Image files", "*.jpg *.jpeg *.png *.webp *.bmp"),
                    ("All files", "*.*"),
                ],
            )
            root.destroy()
            if file_path:
                return file_path
        except Exception:
            pass

    # On Termux (or if GUI picker is unavailable), let user browse/select by number or paste path
    if is_termux():
        search_dirs = [
            os.path.expanduser("~/storage/dcim/Camera"),
            os.path.expanduser("~/storage/pictures"),
            os.path.expanduser("~/storage/downloads"),
            os.getcwd(),
        ]
        found = []
        exts = (".jpg", ".jpeg", ".png", ".webp", ".bmp")
        for d in search_dirs:
            if os.path.isdir(d):
                try:
                    files = [
                        os.path.join(d, f)
                        for f in os.listdir(d)
                        if f.lower().endswith(exts) and os.path.isfile(os.path.join(d, f))
                    ]
                    found.extend(files)
                except PermissionError:
                    pass

        # Show up to 15 most recent images
        found = sorted(set(found), key=lambda p: os.path.getmtime(p), reverse=True)[:15]
        if found:
            print("\nRecent images found:")
            for i, p in enumerate(found, 1):
                size_kb = os.path.getsize(p) / 1024
                print(f"  {i}. {os.path.basename(p)} ({size_kb:.0f} KB) — {os.path.dirname(p)}")
            choice = input("\nEnter image number (1-{0}), or paste a full file path: ".format(len(found))).strip().strip('"').strip("'")
            if choice.isdigit() and 1 <= int(choice) <= len(found):
                return found[int(choice) - 1]
            return choice

    # Standard terminal fallback
    return input("Enter the full path to your image file (or drag & drop it here): ").strip().strip('"').strip("'")


PRESETS = {
    "1": {
        "name": "Signature",
        "suffix": "_sign_final.jpg",
        "size": (140, 60),
        "min_bytes": 11000,      # ~10.7 KB
        "max_bytes": 19000,      # ~18.5 KB
        "target_bytes": 14500,   # ~14.2 KB
        "brightness": 1.50,
        "contrast": 2.00,
        "dpi": (200, 200),
    },
    "2": {
        "name": "Left Thumb Impression",
        "suffix": "_thumb_final.jpg",
        "size": (240, 240),
        "min_bytes": 22000,      # ~21.5 KB
        "max_bytes": 48000,      # ~46.8 KB
        "target_bytes": 32000,   # ~31.2 KB
        "brightness": 1.35,
        "contrast": 1.60,
        "dpi": (200, 200),
    },
    "3": {
        "name": "Hand-written Declaration",
        "suffix": "_declaration_final.jpg",
        "size": (800, 400),
        "min_bytes": 52000,      # ~50.8 KB
        "max_bytes": 96000,      # ~93.7 KB
        "target_bytes": 70000,   # ~68.3 KB
        "brightness": 1.45,
        "contrast": 1.90,
        "dpi": (200, 200),
    },
    "4": {
        "name": "Photograph (Passport Style)",
        "suffix": "_photo_final.jpg",
        "size": (200, 230),
        "min_bytes": 22000,      # ~21.5 KB
        "max_bytes": 48000,      # ~46.8 KB
        "target_bytes": 32000,   # ~31.2 KB
        "brightness": 1.00,
        "contrast": 1.05,
        "dpi": (200, 200),
    },
}


def process_image(input_path, preset):
    if not os.path.isfile(input_path):
        print(f"Error: File not found -> {input_path}")
        return

    img = Image.open(input_path).convert("RGB")

    if preset["brightness"] != 1.0:
        img = ImageEnhance.Brightness(img).enhance(preset["brightness"])
    if preset["contrast"] != 1.0:
        img = ImageEnhance.Contrast(img).enhance(preset["contrast"])

    img = img.resize(preset["size"], Image.Resampling.LANCZOS)

    data = b""
    for q in range(95, 20, -5):
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=q, subsampling=0, dpi=preset["dpi"])
        data = buf.getvalue()
        if len(data) <= preset["max_bytes"]:
            break

    if len(data) < preset["min_bytes"]:
        pad_len = preset["target_bytes"] - len(data) - 4
        comment = b"\xff\xfe" + (pad_len + 2).to_bytes(2, "big") + (b" " * pad_len)
        data = data[:-2] + comment + data[-2:]

    folder = os.path.dirname(os.path.abspath(input_path))
    base_name = os.path.splitext(os.path.basename(input_path))[0]
    output_path = os.path.join(folder, base_name + preset["suffix"])

    with open(output_path, "wb") as f:
        f.write(data)

    size_kb = os.path.getsize(output_path) / 1024
    print(f"\nDone! Saved: {output_path}")
    print(f"Size: {size_kb:.1f} KB | Dimensions: {preset['size'][0]}x{preset['size'][1]} px")


def main():
    print("=== Exam Document Image Formatter ===")
    print("1. Signature (140x60 px, 10-20 KB)")
    print("2. Left Thumb Impression (240x240 px, 20-50 KB)")
    print("3. Hand-written Declaration (800x400 px, 50-100 KB)")
    print("4. Photograph (200x230 px, 20-50 KB)")

    choice = input("\nChoose document type (1-4): ").strip()
    if choice not in PRESETS:
        print("Invalid choice. Please run again and enter 1, 2, 3, or 4.")
        sys.exit(1)

    preset = PRESETS[choice]
    print(f"\nSelect your image for: {preset['name']}...")
    file_path = pick_file()

    if not file_path:
        print("No file selected. Exiting.")
        sys.exit(0)

    process_image(file_path, preset)


if __name__ == "__main__":
    main()
