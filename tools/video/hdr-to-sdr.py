#!/usr/bin/env python3
"""Convert tagged Rec.2020 PQ/HLG video to SDR Rec.709 for SARAH Video Studio.

Uses FFmpeg zscale + floating-point tone mapping. This is HDR input conversion,
not native HDR editing/export. No upload, external service or model required.
"""
import argparse
import json
import math
from pathlib import Path
import subprocess
import tempfile

TRANSFER = {"smpte2084", "arib-std-b67"}
OPERATORS = {"hable", "mobius", "reinhard"}

def hdr_filter(stream, peak, operator, edge):
    if stream.get("color_transfer") not in TRANSFER or stream.get("color_primaries") != "bt2020" or stream.get("color_space") != "bt2020nc":
        raise ValueError("Expected explicitly tagged Rec.2020 non-constant-luminance PQ or HLG input.")
    if stream.get("color_range") not in ("tv", "pc"):
        raise ValueError("Input color range is missing or unsupported. Correct its metadata first.")
    if not math.isfinite(peak) or not 100 <= peak <= 10000 or operator not in OPERATORS or not 64 <= edge <= 1920:
        raise ValueError("Invalid tone mapping parameters.")
    sw,sh=stream["width"],stream["height"]
    if not 2<=sw<=8192 or not 2<=sh<=8192:
        raise ValueError("Unsupported input dimensions.")
    rotation=int(next((x["rotation"] for x in stream.get("side_data_list",[]) if "rotation" in x),stream.get("tags",{}).get("rotate",0)))
    if abs(rotation)%180==90:
        sw,sh=sh,sw
    ratio=min(1,edge/max(sw,sh));w,h=max(2,2*int(sw*ratio/2)),max(2,2*int(sh*ratio/2))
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
        if not a.video.is_file() or a.output.exists() or a.output.suffix.lower()!=".mp4":
            raise ValueError("Choose an existing local video and a new MP4 output.")
        info=json.loads(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_streams","-show_format","-of","json",str(a.video)],timeout=30))
        stream=info["streams"][0];duration=float(stream.get("duration") or info["format"]["duration"])
        if not math.isfinite(duration) or not 0<duration<=60:
            raise ValueError("Use a clip of 60 seconds or less.")
        vf=hdr_filter(stream,a.peak_nits,a.operator,a.edge)
        with tempfile.TemporaryDirectory(dir=a.output.parent) as tmp:
            target=str(Path(tmp)/"sdr.mp4")
            subprocess.run(["ffmpeg","-nostdin","-v","error","-i",str(a.video),"-map","0:v:0","-map","0:a:0?","-vf",vf,
                          "-c:v","libx264","-pix_fmt","yuv420p","-crf","18","-x264-params","colorprim=bt709:transfer=bt709:colormatrix=bt709","-color_primaries","bt709","-color_trc","bt709","-colorspace","bt709","-color_range","tv",
                          "-c:a","aac","-map_metadata","-1","-map_chapters","-1","-t",str(duration),"-movflags","+faststart",target],check=True,timeout=1800)
            with a.output.open("xb"):
                pass
            Path(target).replace(a.output)
            print("Created Rec.709 SDR MP4. Import it in Video Studio.")
    except (ValueError,OSError,KeyError,IndexError,subprocess.SubprocessError) as e:
        p.exit(1,f"HDR conversion failed: {e}\n")

if __name__=="__main__":
    main()
