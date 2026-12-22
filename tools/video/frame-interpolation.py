#!/usr/bin/env python3
"""Local frame interpolation, pitch-preserving slow motion and denoising.

Select either FFmpeg motion compensation or a trusted, compatible pretrained
ONNX binary midpoint interpolation model. No model download or media upload.
The model accepts two float32 NCHW RGB inputs and emits one NCHW RGB frame.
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


def interpolation_input_size(session, source_w, source_h, edge):
    inputs = session.get_inputs()
    if len(inputs) != 2 or any(x.type != "tensor(float)" or len(x.shape) != 4 for x in inputs):
        raise ValueError("Model must accept two NCHW float32 RGB frames.")
    # Matching fixed dimensions are required; dynamic dims use the chosen edge.
    sizes = []
    for x in inputs:
        n, c, h, w = x.shape
        if isinstance(n, int) and n != 1 or isinstance(c, int) and c != 3:
            raise ValueError("Model needs batch one and three RGB channels.")
        sizes.append((h, w))
    factor = min(1, edge / max(source_w, source_h))
    default = [max(2, 2 * round(source_h * factor / 2)), max(2, 2 * round(source_w * factor / 2))]
    dims = []
    for i in range(2):
        fixed = {s[i] for s in sizes if isinstance(s[i], int)}
        if len(fixed) > 1:
            raise ValueError("Model frame dimensions disagree.")
        dims.append(next(iter(fixed)) if fixed else default[i])
    ih, iw = dims
    if not 2 <= iw <= 960 or not 2 <= ih <= 960:
        raise ValueError("Model input exceeds the 960-pixel local processing cap.")
    ratio = min(iw / source_w, ih / source_h)
    fw, fh = min(iw, max(2, 2 * int(source_w*ratio/2))), min(ih, max(2, 2 * int(source_h*ratio/2)))
    # H.264 yuv420p requires an even output.
    fw, fh = fw - fw % 2, fh - fh % 2
    return iw, ih, fw, fh, (iw-fw)//2, (ih-fh)//2


def midpoint(session, a, b, normalization="unit", output_range="unit", output_name=None):
    if a.dtype != np.uint8 or b.dtype != np.uint8 or a.shape != b.shape or a.ndim != 3 or a.shape[2] != 3:
        raise ValueError("Expected two matching RGB8 frames.")
    def tensor(frame):
        x = frame.astype(np.float32).transpose(2,0,1)[None] / 255
        return x*2-1 if normalization == "signed" else x*255 if normalization == "byte" else x
    inputs = session.get_inputs()
    value = np.asarray(session.run([output_name or session.get_outputs()[0].name], {inputs[0].name:tensor(a),inputs[1].name:tensor(b)})[0])
    h,w,_ = a.shape
    if value.shape != (1,3,h,w) or not np.isfinite(value).all():
        raise ValueError("Model must output one finite midpoint RGB frame matching input size.")
    if output_range == "signed":
        value = (value+1)/2
    elif output_range == "byte":
        value = value/255
    return np.ascontiguousarray(np.rint(np.clip(value[0],0,1)*255).astype(np.uint8).transpose(1,2,0))


def scene_cut(a,b):
    # Conservative large color change guard; not a semantic scene detector.
    aa,bb=a[::8,::8].astype(np.float32),b[::8,::8].astype(np.float32)
    return float(np.mean(np.abs(aa-bb))) > 85


def between(a,b,factor,infer):
    if factor not in (2,4):
        raise ValueError("Choose 2× or 4× interpolation.")
    if scene_cut(a,b):
        return [a] * (factor-1)
    mid = infer(a,b)
    return [mid] if factor==2 else [infer(a,mid),mid,infer(mid,b)]


def read_exact(pipe, n):
    data=bytearray()
    while len(data)<n:
        chunk=pipe.read(n-len(data))
        if not chunk:
            break
        data.extend(chunk)
    if data and len(data)!=n:
        raise ValueError("Truncated decoded frame.")
    return data


def audio_tempo(slow):
    return "atempo=0.5" if slow==2 else "atempo=0.5,atempo=0.5" if slow==4 else "anull"


# Restrict demuxers to ordinary self-contained video containers. Playlist,
# concat and image-sequence inputs can open additional files or URLs.
LOCAL_INPUT = ["-protocol_whitelist", "file", "-format_whitelist",
               "mov,matroska,webm,avi,mpegts,mpeg,flv,ogg,asf,mxf,nut"]


def probe_video(path, count_frames=False):
    args = ["ffprobe", "-v", "error", *LOCAL_INPUT,
            "-show_streams", "-show_format", "-of", "json"]
    if count_frames:
        args.append("-count_frames")
    result = subprocess.run([*args, str(path)], check=True, timeout=60 if count_frames else 30,
                            capture_output=True)
    if result.stderr.strip():
        raise ValueError("Media probe reported a decoding or container error.")
    return json.loads(result.stdout)


def positive_number(value):
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) and number > 0 else None


def verify_output(path, width, height, fps, duration, input_fps, slow, has_audio):
    """Check the actual decoded candidate before exposing a successful file."""
    meta = probe_video(path, count_frames=True)
    streams = meta.get("streams", [])
    videos = [s for s in streams if s.get("codec_type") == "video"]
    audios = [s for s in streams if s.get("codec_type") == "audio"]
    if len(videos) != 1 or len(audios) != int(has_audio) or len(streams) != 1 + int(has_audio):
        raise ValueError("Output is missing an expected media stream or has an unexpected stream.")
    video = videos[0]
    actual_duration = positive_number(video.get("duration"))
    frames = positive_number(video.get("nb_read_frames"))
    try:
        actual_rate = Fraction(video.get("avg_frame_rate", "0/1"))
    except (ValueError, TypeError, ZeroDivisionError):
        actual_rate = 0
    # Source sampling and the final encoder frame each round to a frame
    # boundary. Do not mistake that bounded rounding for a truncated output.
    rate = Fraction(fps)
    tolerance = slow / input_fps + 1 / float(rate) + .02
    if (video.get("codec_name") != "h264"
            or (video.get("width"), video.get("height")) != (width, height)
            or video.get("disposition", {}).get("attached_pic")
            or actual_rate != rate or frames is None or actual_duration is None
            or abs(actual_duration - duration) > tolerance
            or abs(frames - actual_duration * float(rate)) > 1.01):
        raise ValueError("Output video has invalid frames, resolution, cadence or duration.")
    if has_audio:
        audio = audios[0]
        if (audio.get("codec_name") != "aac"
                or positive_number(audio.get("nb_read_frames")) is None
                or positive_number(audio.get("duration")) is None):
            raise ValueError("Output audio is empty or invalid.")


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("video",type=Path)
    p.add_argument("output",type=Path)
    mode=p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--model",type=Path,help="Trusted local midpoint ONNX model")
    mode.add_argument("--motion-compensated",action="store_true",help="Classical FFmpeg motion interpolation (not AI)")
    p.add_argument("--factor",type=int,choices=[2,4],default=2)
    p.add_argument("--slow",type=int,choices=[1,2,4],default=2)
    p.add_argument("--fps",type=int,default=24,help="Input sampling frame rate")
    p.add_argument("--edge",type=int,default=480)
    p.add_argument("--normalization",choices=["unit","signed","byte"],default="unit")
    p.add_argument("--output-range",choices=["unit","signed","byte"],default="unit")
    p.add_argument("--output-name")
    p.add_argument("--denoise",action="store_true",help="Apply FFmpeg spatial/temporal hqdn3d to source frames")
    a=p.parse_args();dec=enc=None
    try:
        if not a.video.is_file() or (a.output.exists() or a.output.is_symlink()) or a.output.suffix.lower()!=".mp4" or (a.model and not a.model.is_file()):
            raise ValueError("Choose an existing local video/model and a new MP4 path.")
        if not 8<=a.fps<=30 or not 16<=a.edge<=960 or a.factor<a.slow:
            raise ValueError("Choose 8–30 input fps, edge 16–960 and interpolation factor ≥ slowdown.")
        # A relative local name such as "http:/host/video.mp4" can otherwise
        # be interpreted as a URL by FFmpeg despite Path.is_file() succeeding.
        a.video=a.video.resolve(strict=True)
        a.output=a.output.parent.resolve(strict=True)/a.output.name
        if a.model:
            a.model=a.model.resolve(strict=True)
        meta=probe_video(a.video)
        videos=[s for s in meta.get("streams", []) if s.get("codec_type")=="video"]
        if not videos or videos[0].get("disposition",{}).get("attached_pic"):
            raise ValueError("Choose a video with a playable video stream.")
        v=videos[0];duration=positive_number(v.get("duration")) or positive_number(meta.get("format",{}).get("duration"))
        has_audio=any(s.get("codec_type")=="audio" for s in meta.get("streams", []))
        if duration is None or duration>30 or duration*a.slow>60:
            raise ValueError("Input must be ≤30 seconds and output ≤60 seconds.")
        sw,sh=v["width"],v["height"]
        rotation=int(next((x["rotation"] for x in v.get("side_data_list",[]) if "rotation" in x),v.get("tags",{}).get("rotate",0)))
        if abs(rotation)%180==90:
            sw,sh=sh,sw
        fps=str(Fraction(a.fps*a.factor,a.slow))
        filters=[f"fps={a.fps}"]
        if a.denoise:
            filters.append("hqdn3d=2:2:3:3")
        with tempfile.TemporaryDirectory(dir=a.output.parent) as tmp:
            output=str(Path(tmp)/"result.mp4")
            codec=["-c:v","libx264","-pix_fmt","yuv420p","-crf","18","-c:a","aac","-af",audio_tempo(a.slow),"-t",str(duration*a.slow),"-movflags","+faststart",output]
            if a.motion_compensated:
                ratio=min(1,a.edge/max(sw,sh));fw=max(2,2*int(sw*ratio/2));fh=max(2,2*int(sh*ratio/2))
                if min(fw,fh)<32:
                    raise ValueError("Motion compensation needs both output edges at least 32 pixels.")
                filters += [f"scale={fw}:{fh}","tpad=stop_mode=clone:stop_duration=1",f"minterpolate=fps={a.fps*a.factor}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:scd=fdiff",f"trim=duration={duration}",f"setpts={a.slow}*PTS",f"fps={fps}"]
                subprocess.run(["ffmpeg","-nostdin","-v","error",*LOCAL_INPUT,"-i",str(a.video),"-map","0:v:0","-map","0:a:0?","-vf",",".join(filters),*codec],check=True,timeout=1800)
            else:
                import onnxruntime as ort
                session=ort.InferenceSession(str(a.model),providers=["CPUExecutionProvider"])
                iw,ih,fw,fh,x,y=interpolation_input_size(session,sw,sh,a.edge)
                filters += [f"scale={fw}:{fh}","format=rgb24",f"pad={iw}:{ih}:{x}:{y}"]
                dec=subprocess.Popen(["ffmpeg","-nostdin","-v","error",*LOCAL_INPUT,"-i",str(a.video),"-map","0:v:0","-vf",",".join(filters),"-pix_fmt","rgb24","-f","rawvideo","-"],stdout=subprocess.PIPE)
                enc=subprocess.Popen(["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pixel_format","rgb24","-video_size",f"{fw}x{fh}","-framerate",fps,"-protocol_whitelist","pipe","-i","pipe:0",*LOCAL_INPUT,"-i",str(a.video),"-map","0:v:0","-map","1:a:0?",*codec],stdin=subprocess.PIPE)
                previous=None;count=0
                def emit(frame):
                    enc.stdin.write(np.ascontiguousarray(frame[y:y+fh,x:x+fw]).tobytes())
                def infer(first,second):
                    return midpoint(session,first,second,a.normalization,a.output_range,a.output_name)
                while raw:=read_exact(dec.stdout,iw*ih*3):
                    if count>=30*a.fps+2:
                        raise ValueError("Source exceeded frame budget.")
                    frame=np.frombuffer(raw,np.uint8).reshape(ih,iw,3)
                    if previous is not None:
                        emit(previous)
                        for f in between(previous,frame,a.factor,infer):
                            emit(f)
                    previous=frame;count+=1
                if previous is None:
                    raise ValueError("No decoded frames.")
                # Hold the final input frame to complete its sample interval.
                for _ in range(a.factor):
                    emit(previous)
                dec.stdout.close();enc.stdin.close()
                if dec.wait(timeout=30)!=0 or enc.wait(timeout=30)!=0:
                    raise ValueError("Decode or encode failed.")
            if not Path(output).is_file() or not Path(output).stat().st_size:
                raise ValueError("No output was produced.")
            verify_output(Path(output),fw,fh,fps,duration*a.slow,a.fps,a.slow,has_audio)
            # Both paths are on the same filesystem. Link the fully verified
            # file exclusively, without a zero-byte placeholder or overwrite race.
            os.link(output,a.output)
            print(f"Created {a.factor}× {'model' if a.model else 'motion-compensated'} interpolation at {fps} fps, {a.slow}× slow motion. Import the MP4 in Video Studio.")
    except (ImportError,ValueError,OSError,KeyError,IndexError,subprocess.SubprocessError) as e:
        p.exit(1,f"Frame interpolation failed: {e}\n")
    finally:
        for proc in (dec,enc):
            if proc is not None and proc.poll() is None:
                proc.kill();proc.wait()


if __name__=="__main__":
    main()
