#!/usr/bin/env python3
"""Generate SARAH source-space semantic mattes locally with a trusted ONNX model.

Requires Python, numpy, onnxruntime and ffmpeg/ffprobe. No network or model
download is performed. The model must accept NCHW RGB float32 and return NCHW
segmentation logits/probabilities. Consult your model for normalization,
foreground class IDs and whether its outputs are logits.
"""
import argparse
import json
import math
from pathlib import Path
import subprocess
import sys

import numpy as np


def resize(a, width, height):
    """Bilinear resize over the last two dimensions (edge clamped)."""
    h, w = a.shape[-2:]
    x = np.clip((np.arange(width) + .5) * w / width - .5, 0, w - 1)
    y = np.clip((np.arange(height) + .5) * h / height - .5, 0, h - 1)
    ix, iy = x.astype(int), y.astype(int)
    dx, dy = x - ix, y - iy
    xx, yy = np.minimum(ix + 1, w - 1), np.minimum(iy + 1, h - 1)
    top = a[..., iy[:, None], ix] * (1 - dx) + a[..., iy[:, None], xx] * dx
    bottom = a[..., yy[:, None], ix] * (1 - dx) + a[..., yy[:, None], xx] * dx
    return top * (1 - dy[:, None]) + bottom * dy[:, None]


def alpha_from_output(value, classes, probabilities=False):
    a = np.asarray(value, dtype=np.float32)
    if a.ndim != 4 or a.shape[0] != 1 or not 1 <= a.shape[1] <= 256 or not all(1 <= n <= 2048 for n in a.shape[2:]) or not np.isfinite(a).all():
        raise ValueError("Expected finite [1, C, H, W] segmentation output.")
    a = a[0]
    if probabilities and (np.min(a) < 0 or np.max(a) > 1):
        raise ValueError("Probability output must lie within [0,1].")
    if a.shape[0] == 1:
        if classes != [1]:
            raise ValueError("Single-channel models use foreground class 1.")
        return a[0] if probabilities else 1 / (1 + np.exp(-np.clip(a[0], -80, 80)))
    if not classes or len(set(classes)) != len(classes) or any(c < 0 or c >= a.shape[0] for c in classes):
        raise ValueError("Foreground class IDs are outside the model output.")
    if not probabilities:
        a = np.exp(a - a.max(axis=0, keepdims=True))
        a /= a.sum(axis=0, keepdims=True)
    return np.clip(a[classes].sum(axis=0), 0, 1)


def generate(session, read_frame, times, width, height, classes, normalization, probabilities, size, output_name=None):
    inputs = session.get_inputs()
    if len(inputs) != 1 or inputs[0].type != "tensor(float)" or len(inputs[0].shape) != 4:
        raise ValueError("Model must have one float32 NCHW image input.")
    shape = inputs[0].shape
    if isinstance(shape[0], int) and shape[0] != 1 or isinstance(shape[1], int) and shape[1] != 3:
        raise ValueError("Model input must be batch 1, RGB 3 channels.")
    ih, iw = [n if isinstance(n, int) else size for n in shape[2:]]
    if not all(16 <= n <= 1024 for n in (ih, iw)):
        raise ValueError("Model input edge must be 16–1024 pixels.")
    if output_name is None:
        output_name = session.get_outputs()[0].name
    frames = []
    for time in times:
        rgb = read_frame(time, iw, ih)
        tensor = rgb.astype(np.float32).transpose(2, 0, 1) / 255
        if normalization == "imagenet":
            tensor = (tensor - np.array([.485, .456, .406], dtype=np.float32)[:, None, None]) / np.array([.229, .224, .225], dtype=np.float32)[:, None, None]
        elif normalization == "signed":
            tensor = tensor * 2 - 1
        out = session.run([output_name], {inputs[0].name: tensor[None]})[0]
        alpha = np.rint(resize(alpha_from_output(out, classes, probabilities), width, height) * 255).astype(np.uint8)
        frames.append({"time": round(float(time), 6), "alpha": alpha.tobytes().hex()})
    return {"schema": "sarah-subject-matte-v2" if max(width, height) > 64 else "sarah-subject-matte-v1", "width": width, "height": height, "frames": frames}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("video", type=Path)
    p.add_argument("model", type=Path, help="Trusted local ONNX segmentation model")
    p.add_argument("output", type=Path)
    p.add_argument("--classes", default="1", help="Comma-separated foreground class IDs")
    p.add_argument("--probabilities", action="store_true", help="Model returns probabilities instead of logits")
    p.add_argument("--normalization", choices=["imagenet", "unit", "signed"], default="imagenet")
    p.add_argument("--size", type=int, default=256, help="Dynamic model input size")
    p.add_argument("--output-name", help="Segmentation output tensor name")
    p.add_argument("--frames", type=int, default=24)
    p.add_argument("--matte-edge", type=int, choices=[64, 128], default=64, help="Output matte resolution; 128-edge requires at most 16 frames")
    p.add_argument("--start", type=float, default=0)
    p.add_argument("--end", type=float)
    args = p.parse_args()
    try:
        if not args.video.is_file() or not args.model.is_file() or args.output.exists():
            raise ValueError("Choose existing local video/model files and a new output file.")
        if not 1 <= args.frames <= (16 if args.matte_edge == 128 else 32) or not 16 <= args.size <= 1024:
            raise ValueError("Choose 1–32 frames (1–16 at 128 edge) and model size 16–1024.")
        import onnxruntime as ort
        meta = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_streams", "-show_format", "-of", "json", str(args.video)], timeout=30))
        stream = meta["streams"][0]
        duration = float(stream.get("duration") or meta["format"]["duration"])
        end = min(duration, args.end if args.end is not None else duration)
        if not math.isfinite(end) or not math.isfinite(args.start) or not 0 <= args.start < end:
            raise ValueError("Invalid source-time interval.")
        # Sample centers of equal intervals; never seek the terminal frame.
        times = [args.start + (end - args.start) * (i + .5) / args.frames for i in range(args.frames)]
        rotation = int(next((x["rotation"] for x in stream.get("side_data_list", []) if "rotation" in x), stream.get("tags", {}).get("rotate", 0)))
        sw, sh = stream["width"], stream["height"]
        if abs(rotation) % 180 == 90:
            sw, sh = sh, sw
        mw, mh = max(4, round(args.matte_edge * sw / max(sw, sh))), max(4, round(args.matte_edge * sh / max(sw, sh)))
        def read_frame(time, w, h):
            raw = subprocess.check_output(["ffmpeg", "-nostdin", "-v", "error", "-ss", str(time), "-i", str(args.video), "-map", "0:v:0", "-frames:v", "1", "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], timeout=30)
            if len(raw) != w * h * 3:
                raise ValueError(f"No frame decoded at source time {time:.3f}.")
            return np.frombuffer(raw, dtype=np.uint8).reshape(h, w, 3)
        # CPU is deliberate: the optional tool must run without GPU providers.
        session = ort.InferenceSession(str(args.model), providers=["CPUExecutionProvider"])
        result = generate(session, read_frame, times, mw, mh, [int(x) for x in args.classes.split(",")], args.normalization, args.probabilities, args.size, args.output_name)
        with args.output.open("x", encoding="utf-8") as f:
            json.dump(result, f, separators=(",", ":"))
        print(f"Generated {len(times)} semantic mattes. Import the JSON in SARAH Video Studio.")
    except (ImportError, ValueError, OSError, KeyError, IndexError, subprocess.SubprocessError) as e:
        p.exit(1, f"Matte generation failed: {e}\n")


if __name__ == "__main__":
    main()
