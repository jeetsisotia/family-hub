import importlib.util
from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
import hashlib

spec=importlib.util.spec_from_file_location("hdr_to_sdr",Path(__file__).with_name("hdr-to-sdr.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

SCRIPT = Path(__file__).with_name("hdr-to-sdr.py").resolve()
HAS_FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")


def synthetic_hdr(path, trc="smpte2084", audio=True, select=None):
    params = f"setparams=range=limited:color_primaries=bt2020:color_trc={trc}:colorspace=bt2020nc"
    if select:
        params = f"select={select}," + params
    args = ["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i",
            "testsrc2=s=128x72:r=12:d=1"]
    if audio:
        args += ["-f", "lavfi", "-i", "sine=frequency=440:duration=1"]
    args += ["-vf", params, "-c:v", "libx264", "-x264-params",
             f"colorprim=bt2020:transfer={trc}:colormatrix=bt2020nc", "-pix_fmt", "yuv420p",
             "-color_primaries", "bt2020", "-color_trc", trc, "-colorspace", "bt2020nc",
             "-color_range", "tv", "-fps_mode", "vfr"]
    if audio:
        args += ["-c:a", "aac", "-shortest"]
    subprocess.run([*args, str(path)], check=True, timeout=30)


def run_cli(source, output, cwd=None):
    return subprocess.run([sys.executable, str(SCRIPT), str(source), str(output),
                           "--edge", "128"], capture_output=True, text=True,
                          cwd=cwd, timeout=60)


def media_info(path):
    return json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-count_frames", "-show_streams", "-of", "json", str(path)],
        timeout=30))


class HDRTests(unittest.TestCase):
    def test_metadata_gate(self):
        v={"color_transfer":"smpte2084","color_primaries":"bt2020","color_space":"bt2020nc","color_range":"tv","width":1920,"height":1080}
        self.assertIn("transferin=smpte2084",m.hdr_filter(v,1000,"hable",1280))
        self.assertIn("w=1280:h=720",m.hdr_filter(v,1000,"hable",1280))
        self.assertIn("transferin=arib-std-b67",m.hdr_filter({**v,"color_transfer":"arib-std-b67"},1000,"mobius",1280))
        for bad in ({**v,"color_transfer":"bt709"},{**v,"color_range":"unknown"},{**v,"color_primaries":"bt709"}):
            with self.assertRaises(ValueError):m.hdr_filter(bad,1000,"hable",1280)

    def test_candidate_gate(self):
        video = {"codec_type": "video", "codec_name": "h264", "pix_fmt": "yuv420p",
                 "width": 128, "height": 72, "nb_read_frames": "12", "duration": "1",
                 "avg_frame_rate": "12/1", "color_primaries": "bt709",
                 "color_transfer": "bt709", "color_space": "bt709", "color_range": "tv"}
        audio = {"codec_type": "audio", "codec_name": "aac", "duration": "1",
                 "nb_read_frames": "44"}
        with patch.object(m, "probe", return_value={"streams": [video, audio]}):
            m.verify_output(Path("unused.mp4"), (128, 72), 1, 12, True)
        bad_streams = [
            [], [video], [audio], [video, audio, audio],
            [{**video, "nb_read_frames": "0"}, audio],
            [{**video, "nb_read_frames": "11"}, audio],
            [{**video, "color_transfer": "smpte2084"}, audio],
            [{**video, "pix_fmt": "yuv444p"}, audio],
            [{**video, "width": 64}, audio],
            [{**video, "avg_frame_rate": "0/0"}, audio],
            [{**video, "duration": ".2"}, audio],
            [video, {**audio, "nb_read_frames": "0"}],
            [video, {**audio, "duration": "N/A"}],
        ]
        for streams in bad_streams:
            with self.subTest(streams=streams), patch.object(m, "probe", return_value={"streams": streams}):
                with self.assertRaises(ValueError):
                    m.verify_output(Path("unused.mp4"), (128, 72), 1, 12, True)
        with patch.object(m, "probe", return_value={"streams": [video, audio]}):
            with self.assertRaises(ValueError):
                m.verify_output(Path("unused.mp4"), (128, 72), 1, 12, False)

    def require_tonemap(self):
        filters = subprocess.check_output(["ffmpeg", "-hide_banner", "-filters"],
                                          stderr=subprocess.STDOUT, text=True)
        if "zscale " not in filters or "tonemap " not in filters:
            self.skipTest("zscale/tonemap filter unavailable")

    @unittest.skipUnless(HAS_FFMPEG, "FFmpeg unavailable")
    def test_synthetic_tagged_pq_and_hlg_conversion_with_audio(self):
        self.require_tonemap()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for trc in ("smpte2084", "arib-std-b67"):
                with self.subTest(trc=trc):
                    source = root / f"{trc}.mp4"
                    target = root / f"{trc}-sdr.mp4"
                    synthetic_hdr(source, trc)
                    digest = hashlib.sha256(source.read_bytes()).digest()
                    result = run_cli(source, target)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    v, a = media_info(target)["streams"]
                    self.assertEqual((v["width"], v["height"]), (128, 72))
                    self.assertEqual((v["color_primaries"], v["color_transfer"], v["color_space"], v["color_range"]),
                                     ("bt709", "bt709", "bt709", "tv"))
                    self.assertEqual((v["codec_name"], v["pix_fmt"], v["nb_read_frames"], v["avg_frame_rate"]),
                                     ("h264", "yuv420p", "12", "12/1"))
                    self.assertAlmostEqual(float(v["duration"]), 1, places=2)
                    self.assertEqual(a["codec_name"], "aac")
                    self.assertGreater(int(a["nb_read_frames"]), 0)
                    self.assertLess(abs(float(a["duration"]) - 1), .13)
                    self.assertEqual(hashlib.sha256(source.read_bytes()).digest(), digest)

    @unittest.skipUnless(HAS_FFMPEG, "FFmpeg unavailable")
    def test_rotated_mov_no_audio_and_no_clobber(self):
        self.require_tonemap()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            input = root / "plain.mov"
            source = root / "rotated.mov"
            target = root / "output.mp4"
            synthetic_hdr(input, audio=False)
            help_text = subprocess.check_output(["ffmpeg", "-hide_banner", "-h", "full"],
                                                stderr=subprocess.STDOUT, text=True)
            rotation = (["-display_rotation", "90", "-i", str(input), "-c", "copy"]
                        if "-display_rotation" in help_text else
                        ["-i", str(input), "-c", "copy", "-metadata:s:v:0", "rotate=90"])
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *rotation, str(source)],
                           check=True, timeout=30)
            self.assertEqual(m.output_size(media_info(source)["streams"][0], 128), (72, 128))
            result = run_cli(source, target)
            self.assertEqual(result.returncode, 0, result.stderr)
            streams = media_info(target)["streams"]
            self.assertEqual(len(streams), 1)
            self.assertEqual((streams[0]["width"], streams[0]["height"]), (72, 128))
            self.assertEqual(streams[0]["nb_read_frames"], "12")
            previous = target.read_bytes()
            reject = run_cli(source, target)
            self.assertNotEqual(reject.returncode, 0)
            self.assertEqual(target.read_bytes(), previous)
            link = root / "link.mp4"
            missing = root / "missing.mp4"
            try:
                link.symlink_to(missing)
            except OSError:
                return
            reject = run_cli(source, link)
            self.assertNotEqual(reject.returncode, 0)
            self.assertTrue(link.is_symlink())
            self.assertFalse(missing.exists())

    @unittest.skipUnless(HAS_FFMPEG, "FFmpeg unavailable")
    def test_candidate_failure_and_racing_writer_never_publish_placeholder(self):
        self.require_tonemap()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source.mp4"
            output = root / "output.mp4"
            synthetic_hdr(source, audio=False)
            argv = [str(SCRIPT), str(source), str(output), "--edge", "128"]
            with patch.object(sys, "argv", argv), patch.object(
                    m, "verify_output", side_effect=ValueError("injected verifier failure")):
                with self.assertRaises(SystemExit) as fail:
                    m.main()
                self.assertNotEqual(fail.exception.code, 0)
            self.assertFalse(output.exists())

            verify = m.verify_output
            def racing_writer(*args):
                verify(*args)
                output.write_bytes(b"racing writer")
            with patch.object(sys, "argv", argv), patch.object(
                    m, "verify_output", side_effect=racing_writer):
                with self.assertRaises(SystemExit) as fail:
                    m.main()
                self.assertNotEqual(fail.exception.code, 0)
            self.assertEqual(output.read_bytes(), b"racing writer")
            self.assertEqual({p.name for p in root.iterdir()}, {"source.mp4", "output.mp4"})

    @unittest.skipUnless(HAS_FFMPEG, "FFmpeg unavailable")
    def test_variable_frame_rate_retains_timing(self):
        self.require_tonemap()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "vfr.mp4"
            target = root / "vfr-sdr.mp4"
            synthetic_hdr(source, audio=False,
                          select="'not(mod(n,5))+eq(mod(n,5),2)'")
            result = run_cli(source, target)
            self.assertEqual(result.returncode, 0, result.stderr)
            def pts(path):
                info = json.loads(subprocess.check_output(
                    ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_frames",
                     "-show_entries", "frame=best_effort_timestamp_time", "-of", "json", str(path)],
                    timeout=30))
                return [float(f["best_effort_timestamp_time"]) for f in info["frames"]]
            src, dst = pts(source), pts(target)
            self.assertGreater(len(src), 2)
            self.assertEqual(len(src), len(dst))
            for x, y in zip(src, dst):
                self.assertLess(abs(x-y), .002)

    @unittest.skipUnless(HAS_FFMPEG, "FFmpeg unavailable")
    def test_rejects_real_empty_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            candidate = Path(tmp) / "empty.mp4"
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i",
                            "testsrc2=s=128x72:r=12", "-t", "0", "-c:v", "libx264",
                            str(candidate)], check=True, timeout=30)
            self.assertGreater(candidate.stat().st_size, 0)
            with self.assertRaises(ValueError):
                m.verify_output(candidate, (128, 72), 1, 12, False)

    @unittest.skipUnless(HAS_FFMPEG, "FFmpeg unavailable")
    def test_url_shaped_local_filename_and_playlist_do_not_request_network(self):
        self.require_tonemap()
        requests = []
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                requests.append(self.path)
                self.send_error(404)
            def log_message(self, *args):
                pass
        server = HTTPServer(("127.0.0.1", 0), Handler)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                relative = Path(f"http:/127.0.0.1:{server.server_port}/video.mp4")
                source = root / relative
                source.parent.mkdir(parents=True)
                synthetic_hdr(source, audio=False)
                result = run_cli(relative, root / "output.mp4", cwd=root)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue((root / "output.mp4").is_file())
                playlist = root / "disguised.mp4"
                playlist.write_text(f"#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nhttp://127.0.0.1:{server.server_port}/video.mp4\n#EXT-X-ENDLIST\n")
                reject = run_cli(playlist, root / "playlist-out.mp4")
                self.assertNotEqual(reject.returncode, 0)
                self.assertFalse((root / "playlist-out.mp4").exists())
                concat = root / "concat.mp4"
                concat.write_text(f"ffconcat version 1.0\nfile '{source}'\n")
                reject = run_cli(concat, root / "concat-out.mp4")
                self.assertNotEqual(reject.returncode, 0)
                self.assertFalse((root / "concat-out.mp4").exists())
                self.assertEqual(requests, [])
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)


if __name__=="__main__":
    unittest.main()
