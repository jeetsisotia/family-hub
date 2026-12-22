#!/usr/bin/env python3
"""Convert tagged Rec.2020 PQ/HLG video to SDR Rec.709 for SARAH Video Studio.

Uses FFmpeg zscale + floating-point tone mapping. This is HDR input conversion,
not native HDR editing/export. No upload, external service or model required.
"""
import argparse
import json
import math
import os
from fractions import Fraction
from pathlib import Path
import subprocess
import tempfile

TRANSFER = {"smpte2084", "arib-std-b67"}
OPERATORS = {"hable", "mobius", "reinhard"}
# Ordinary, self-contained media containers only. Exclude playlist, concat,
# SDP, image sequences and other demuxers that can open secondary files/URLs.
LOCAL_INPUT = ["-protocol_whitelist", "file", "-format_whitelist",
               "mov,matroska,webm,avi,mpegts,mpeg,flv,ogg,asf,mxf,nut"]


def probe(path, count_frames=False, video_only=False):
    args = ["ffprobe", "-v", "error", *LOCAL_INPUT]
    if count_frames:
        args.append("-count_frames")
    if video_only:
        args.extend(["-select_streams", "v:0"])
    result = subprocess.run([*args, "-show_streams", "-show_format", "-of", "json", str(path)],
                            check=True, timeout=1800 if count_frames else 30, capture_output=True)
    if result.stderr.strip():
        raise ValueError("Media probe reported a decoding or container error.")
    return json.loads(result.stdout)


def positive_number(value):
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) and number > 0 else None


def decoded_frames(stream):
    try:
        count = int(stream.get("nb_read_frames"))
    except (TypeError, ValueError, OverflowError):
        return 0
    return max(count, 0)


def frame_rate(stream):
    try:
        rate = Fraction(stream.get("avg_frame_rate", "0/1"))
    except (TypeError, ValueError, ZeroDivisionError):
        return None
    return rate if rate > 0 else None


def output_size(stream, edge):
    sw, sh = stream["width"], stream["height"]
    if not 2 <= sw <= 8192 or not 2 <= sh <= 8192:
        raise ValueError("Unsupported input dimensions.")
    rotation = int(next((x["rotation"] for x in stream.get("side_data_list", []) if "rotation" in x),
                        stream.get("tags", {}).get("rotate", 0)))
    if abs(rotation) % 180 == 90:
        sw, sh = sh, sw
    ratio = min(1, edge / max(sw, sh))
    return max(2, 2 * int(sw * ratio / 2)), max(2, 2 * int(sh * ratio / 2))


def verify_output(path, size, duration, source_frames, has_audio):
    """Decode the candidate before exposing it at the requested destination."""
    info = probe(path, count_frames=True)
    streams = info.get("streams", [])
    videos = [s for s in streams if s.get("codec_type") == "video"]
    audios = [s for s in streams if s.get("codec_type") == "audio"]
    if len(videos) != 1 or len(audios) != int(has_audio) or len(streams) != 1 + int(has_audio):
        raise ValueError("Output has missing or unexpected media streams.")
    v = videos[0]
    length = positive_number(v.get("duration"))
    # Permit rounding at frame/timestamp boundaries without accepting lost
    # frames. Count comparison also supports variable-frame-rate sources.
    tolerance = max(.02, duration / source_frames + .002) if source_frames > 0 else 0
    if (source_frames < 1 or decoded_frames(v) != source_frames or length is None
            or abs(length - duration) > tolerance or not frame_rate(v)
            or v.get("codec_name") != "h264" or v.get("pix_fmt") != "yuv420p"
            or (v.get("width"), v.get("height")) != size
            or v.get("disposition", {}).get("attached_pic")
            or (v.get("color_primaries"), v.get("color_transfer"),
                v.get("color_space"), v.get("color_range")) != ("bt709", "bt709", "bt709", "tv")):
        raise ValueError("Output video has invalid frames, dimensions, cadence, duration or SDR metadata.")
    if has_audio:
        a = audios[0]
        if (a.get("codec_name") != "aac" or not decoded_frames(a)
                or positive_number(a.get("duration")) is None):
            raise ValueError("Output audio is empty or invalid.")

def hdr_filter(stream, peak, operator, edge):
    if stream.get("color_transfer") not in TRANSFER or stream.get("color_primaries") != "bt2020" or stream.get("color_space") != "bt2020nc":
        raise ValueError("Expected explicitly tagged Rec.2020 non-constant-luminance PQ or HLG input.")
    if stream.get("color_range") not in ("tv", "pc"):
        raise ValueError("Input color range is missing or unsupported. Correct its metadata first.")
    if not math.isfinite(peak) or not 100 <= peak <= 10000 or operator not in OPERATORS or not 64 <= edge <= 1920:
        raise ValueError("Invalid tone mapping parameters.")
    w,h=output_size(stream,edge)
    transfer=stream["color_transfer"];rng="limited" if stream["color_range"]=="tv" else "full"
    # Linearize the input with explicit metadata, convert primaries, tone-map,
    # then encode limited-range SDR with Rec.709 transfer and matrix.
    return (f"zscale=w={w}:h={h}:primariesin=2020:transferin={transfer}:matrixin=2020_ncl:rangein={rng}:transfer=linear:npl=100,"
            f"format=gbrpf32le,zscale=primaries=709,tonemap=tonemap={operator}:desat=2:peak={peak/100:.6g},"
            "zscale=transfer=709:matrix=709:range=limited,format=yuv420p")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("video",type=Path);p.add_argument("output",type=Path)
    p.add_argument("--peak-nits",type=float,default=1000,help="Assumed input peak luminance; use mastering information when known")
    p.add_argument("--operator",choices=sorted(OPERATORS),default="hable")
    p.add_argument("--edge",type=int,default=1280)
    a=p.parse_args()
    try:
        if (not a.video.is_file() or a.output.exists() or a.output.is_symlink()
                or a.output.suffix.lower() != ".mp4"):
            raise ValueError("Choose an existing local video and a new MP4 output.")
        # A URL-shaped relative path can be an existing local file while
        # FFmpeg interprets the same raw string as a network input.
        a.video = a.video.resolve(strict=True)
        a.output = a.output.parent.resolve(strict=True) / a.output.name
        info = probe(a.video)
        videos = [s for s in info.get("streams", []) if s.get("codec_type") == "video"]
        if not videos or videos[0].get("disposition", {}).get("attached_pic"):
            raise ValueError("Choose a video with a playable video stream.")
        stream = videos[0]
        duration = positive_number(stream.get("duration")) or positive_number(info.get("format", {}).get("duration"))
        has_audio = any(s.get("codec_type") == "audio" for s in info.get("streams", []))
        if duration is None or duration > 60:
            raise ValueError("Use a clip of 60 seconds or less.")
        vf = hdr_filter(stream, a.peak_nits, a.operator, a.edge)
        size = output_size(stream, a.edge)
        source_frames = decoded_frames(probe(a.video, count_frames=True, video_only=True)["streams"][0])
        if source_frames < 1:
            raise ValueError("Input video has no decoded frames.")
        with tempfile.TemporaryDirectory(dir=a.output.parent) as tmp:
            target = Path(tmp) / "sdr.mp4"
            subprocess.run(["ffmpeg","-nostdin","-v","error","-xerror",*LOCAL_INPUT,"-i",str(a.video),"-map","0:v:0","-map","0:a:0?","-vf",vf,
                          "-c:v","libx264","-pix_fmt","yuv420p","-crf","18","-x264-params","colorprim=bt709:transfer=bt709:colormatrix=bt709","-color_primaries","bt709","-color_trc","bt709","-colorspace","bt709","-color_range","tv",
                          "-fps_mode","passthrough","-enc_time_base:v","-1","-c:a","aac","-map_metadata","-1","-map_chapters","-1","-t",str(duration),"-movflags","+faststart",str(target)],check=True,timeout=1800)
            verify_output(target, size, duration, source_frames, has_audio)
            # Install exclusively in the same filesystem; never expose an
            # unverified/zero-byte placeholder or overwrite a racing writer.
            os.link(target, a.output)
            print("Created Rec.709 SDR MP4. Import it in Video Studio.")
    except (ValueError,OSError,KeyError,IndexError,subprocess.SubprocessError) as e:
        p.exit(1,f"HDR conversion failed: {e}\n")

if __name__=="__main__":
    main()
