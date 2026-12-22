#!/usr/bin/env python3
"""Run a trusted local pretrained ONNX RGB super-resolution model on video.

Requires NumPy, ONNX Runtime, FFmpeg and FFprobe. No model download/upload.
Supports a single float32 NCHW RGB input and one NCHW RGB output at 2x/4x.
Produces an H.264/AAC CFR MP4 for import into SARAH Video Studio.
"""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile
from fractions import Fraction

import numpy as np


def model_input_size(session, source_w, source_h, edge, scale):
    inputs = session.get_inputs()
    if len(inputs) != 1 or inputs[0].type != "tensor(float)" or len(inputs[0].shape) != 4:
        raise ValueError("Model needs one float32 NCHW RGB input.")
    n, c, h, w = inputs[0].shape
    if isinstance(n, int) and n != 1 or isinstance(c, int) and c != 3:
        raise ValueError("Model expects batch one and three RGB channels.")
    factor = min(1, edge / max(source_w, source_h))
    iw = w if isinstance(w, int) else max(2, 2 * round(source_w * factor / 2))
    ih = h if isinstance(h, int) else max(2, 2 * round(source_h * factor / 2))
    if not 2 <= iw <= 960 or not 2 <= ih <= 960 or max(iw, ih) * scale > 1920:
        raise ValueError("Model input/output exceeds the local resolution cap.")
    factor = min(iw / source_w, ih / source_h)
    fw, fh = max(2, 2 * int(source_w * factor / 2)), max(2, 2 * int(source_h * factor / 2))
    fw, fh = min(fw, iw), min(fh, ih)
    return iw, ih, fw, fh, (iw - fw) // 2, (ih - fh) // 2


def upscale_frame(session, rgb, scale, crop, normalization="unit", output_range="unit", output_name=None):
    h, w, channels = rgb.shape
    if rgb.dtype != np.uint8 or channels != 3:
        raise ValueError("Expected RGB8 frame.")
    tensor = rgb.astype(np.float32).transpose(2, 0, 1)[None] / 255
    if normalization == "signed":
        tensor = tensor * 2 - 1
    elif normalization == "byte":
        tensor *= 255
    out = np.asarray(session.run([output_name or session.get_outputs()[0].name], {session.get_inputs()[0].name: tensor})[0])
    if out.shape != (1, 3, h * scale, w * scale) or not np.isfinite(out).all():
        raise ValueError("Model output must be finite RGB at the selected integer scale.")
    if output_range == "signed":
        out = (out + 1) / 2
    elif output_range == "byte":
        out = out / 255
    x, y, fw, fh = crop
    out = out[0, :, y*scale:(y+fh)*scale, x*scale:(x+fw)*scale]
    return np.ascontiguousarray(np.rint(np.clip(out, 0, 1) * 255).astype(np.uint8).transpose(1, 2, 0))


def read_exact(pipe, n):
    data = bytearray()
    while len(data) < n:
        chunk = pipe.read(n - len(data))
        if not chunk:
            break
        data.extend(chunk)
    if data and len(data) != n:
        raise ValueError("Truncated decoded video frame.")
    return data



# Permit only local, self-contained media containers, not playlist/concat or
# image demuxers that can follow additional references.
LOCAL_INPUT = ["-protocol_whitelist", "file", "-format_whitelist",
               "mov,matroska,webm,avi,mpegts,mpeg,flv,ogg,asf,mxf,nut"]


def positive_number(value):
    try:
        n = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return n if math.isfinite(n) and n > 0 else None


def probe_video(path, count_frames=False):
    args = ["ffprobe", "-v", "error", *LOCAL_INPUT,
            "-show_streams", "-show_format", "-of", "json"]
    if count_frames:
        args.append("-count_frames")
    result = subprocess.run([*args, str(path)], check=True, capture_output=True,
                            timeout=60 if count_frames else 30)
    if result.stderr.strip():
        raise ValueError("Media probe reported a decoding or container error.")
    return json.loads(result.stdout)


def verify_output(path, width, height, fps, duration, count, has_audio):
    """Verify decoded frames and expected stream properties before publication."""
    info = probe_video(path, count_frames=True)
    streams = info.get("streams", [])
    videos = [s for s in streams if s.get("codec_type") == "video"]
    audios = [s for s in streams if s.get("codec_type") == "audio"]
    if len(videos) != 1 or len(audios) != int(has_audio) or len(streams) != 1 + int(has_audio):
        raise ValueError("Output is missing an expected media stream or has an unexpected stream.")
    v = videos[0]
    actual_duration = positive_number(v.get("duration"))
    frames = positive_number(v.get("nb_read_frames"))
    try:
        rate = Fraction(v.get("avg_frame_rate", "0/1"))
    except (ValueError, TypeError, ZeroDivisionError):
        rate = 0
    # Sampling and -t each round at video frame boundaries. Require the
    # decoded count to match the encoded count apart from a final-frame trim.
    if (v.get("codec_name") != "h264" or v.get("pix_fmt") != "yuv420p"
            or (v.get("width"), v.get("height")) != (width, height)
            or v.get("disposition", {}).get("attached_pic") or rate != fps
            or frames is None or actual_duration is None
            or not count - 1 <= frames <= count
            or abs(actual_duration - duration) > 1 / fps + .02
            or abs(frames - actual_duration * fps) > 1.01):
        raise ValueError("Output video has invalid frames, resolution, cadence or duration.")
    if has_audio:
        audio = audios[0]
        if (audio.get("codec_name") != "aac"
                or positive_number(audio.get("nb_read_frames")) is None
                or positive_number(audio.get("duration")) is None):
            raise ValueError("Output audio is empty or invalid.")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("video", type=Path)
    p.add_argument("model", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--scale", type=int, choices=[2, 4], default=2)
    p.add_argument("--input-edge", type=int, default=480)
    p.add_argument("--fps", type=int, default=24)
    p.add_argument("--normalization", choices=["unit", "signed", "byte"], default="unit")
    p.add_argument("--output-range", choices=["unit", "signed", "byte"], default="unit")
    p.add_argument("--output-name")
    a = p.parse_args()
    dec = enc = None
    try:
        if not a.video.is_file() or not a.model.is_file() or (a.output.exists() or a.output.is_symlink()) or a.output.suffix.lower() != ".mp4":
            raise ValueError("Choose local input/model files and a new .mp4 output path.")
        if not 16 <= a.input_edge <= 960 or not 1 <= a.fps <= 30:
            raise ValueError("Invalid input resolution or frame rate.")

        # Canonical absolute paths prevent specially named local files from
        # being interpreted as protocol URLs by FFmpeg.
        a.video = a.video.resolve(strict=True)
        a.model = a.model.resolve(strict=True)
        a.output = a.output.parent.resolve(strict=True) / a.output.name
        meta = probe_video(a.video)
        videos = [s for s in meta.get("streams", []) if s.get("codec_type") == "video"]
        if not videos or videos[0].get("disposition", {}).get("attached_pic"):
            raise ValueError("Choose a video with a playable video stream.")
        v = videos[0]
        duration = positive_number(v.get("duration")) or positive_number(meta.get("format", {}).get("duration"))
        has_audio = any(s.get("codec_type") == "audio" for s in meta.get("streams", []))
        if duration is None or duration > 60:
            raise ValueError("Use a source of 1 minute or less.")
        sw, sh = v["width"], v["height"]
        if not isinstance(sw, int) or not isinstance(sh, int) or min(sw, sh) < 1:
            raise ValueError("Invalid source dimensions.")
        rotation = int(next((x["rotation"] for x in v.get("side_data_list", []) if "rotation" in x), v.get("tags", {}).get("rotate", 0)))
        if abs(rotation) % 180 == 90:
            sw, sh = sh, sw
        import onnxruntime as ort
        session = ort.InferenceSession(str(a.model), providers=["CPUExecutionProvider"])
        iw, ih, fw, fh, x, y = model_input_size(session, sw, sh, a.input_edge, a.scale)
        ow, oh = fw * a.scale, fh * a.scale
        with tempfile.TemporaryDirectory(dir=a.output.parent) as tmp:
            output = str(Path(tmp) / "render.mp4")
            dec = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-xerror", *LOCAL_INPUT, "-i", str(a.video), "-map", "0:v:0", "-vf", f"fps={a.fps},scale={fw}:{fh},pad={iw}:{ih}:{x}:{y}", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"], stdout=subprocess.PIPE)
            enc = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-f", "rawvideo", "-pixel_format", "rgb24", "-video_size", f"{ow}x{oh}", "-framerate", str(a.fps), "-protocol_whitelist", "pipe", "-i", "pipe:0", *LOCAL_INPUT, "-i", str(a.video), "-map", "0:v:0", "-map", "1:a:0?", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-c:a", "aac", "-t", str(duration), "-movflags", "+faststart", output], stdin=subprocess.PIPE)
            count = 0
            while raw := read_exact(dec.stdout, iw * ih * 3):
                if count >= 60 * a.fps + 2:
                    raise ValueError("Source exceeded the frame budget.")
                rgb = np.frombuffer(raw, np.uint8).reshape(ih, iw, 3)
                frame = upscale_frame(session, rgb, a.scale, (x,y,fw,fh), a.normalization, a.output_range, a.output_name)
                enc.stdin.write(frame.tobytes())
                count += 1
            dec.stdout.close()
            enc.stdin.close()
            if dec.wait(timeout=30) != 0 or enc.wait(timeout=30) != 0 or not count:
                raise ValueError("Decode or encoding failed.")
            if not Path(output).is_file() or not Path(output).stat().st_size:
                raise ValueError("No output was produced.")
            verify_output(Path(output), ow, oh, a.fps, duration, count, has_audio)
            # Publish only the verified file; exclusive link cannot overwrite
            # an existing target, and leaves no empty placeholder on failure.
            os.link(output, a.output)
            print(f"Enhanced {count} frames at {ow}x{oh}. Import the MP4 in Video Studio.")
    except (ImportError, ValueError, OSError, KeyError, IndexError, subprocess.SubprocessError) as e:
        p.exit(1, f"Super-resolution failed: {e}\n")
    finally:
        for proc in (dec, enc):
            if proc is not None and proc.poll() is None:
                proc.kill()
                proc.wait()


if __name__ == "__main__":
    main()
