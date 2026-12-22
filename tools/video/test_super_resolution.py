import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
from pathlib import Path
from types import SimpleNamespace
import unittest
import io
import numpy as np

spec = importlib.util.spec_from_file_location("super_resolution", Path(__file__).with_name("super-resolution.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class Session:
    def get_inputs(self): return [SimpleNamespace(name="image", type="tensor(float)", shape=[1, 3, 8, 8])]
    def get_outputs(self): return [SimpleNamespace(name="output")]
    def run(self, names, inputs):
        assert names == ["output"]
        return [np.repeat(np.repeat(inputs["image"], 2, axis=2), 2, axis=3)]

class SuperResolutionTests(unittest.TestCase):
    def test_compatible_model_preserves_crop_and_output_shape(self):
        session = Session()
        self.assertEqual(m.model_input_size(session, 16, 8, 480, 2), (8,8,8,4,0,2))
        rgb = np.zeros((8,8,3), np.uint8)
        rgb[2:6,:,:] = [230, 40, 15]
        out = m.upscale_frame(session, rgb, 2, (0,2,8,4))
        self.assertEqual(out.shape, (8,16,3))
        self.assertTrue(np.all(out == [230,40,15]))

    def test_model_shape_and_truncated_frame_fail_closed(self):
        with self.assertRaises(ValueError):
            m.upscale_frame(Session(), np.zeros((8,8,3), np.uint8), 4, (0,0,8,8))
        with self.assertRaises(ValueError):
            m.read_exact(io.BytesIO(b"a"), 2)
        self.assertEqual(m.read_exact(io.BytesIO(b""), 2), b"")


    def test_verify_output_rejects_missing_invalid_and_truncated_tracks(self):
        video = {"codec_type": "video", "codec_name": "h264", "pix_fmt": "yuv420p",
                 "width": 16, "height": 12, "avg_frame_rate": "8/1",
                 "duration": "1.0", "nb_read_frames": "8"}
        audio = {"codec_type": "audio", "codec_name": "aac", "duration": "1",
                 "nb_read_frames": "43"}
        def verify(streams, has_audio=True):
            with patch.object(m, "probe_video", return_value={"streams": streams}):
                m.verify_output(Path("candidate.mp4"), 16, 12, 8, 1, 8, has_audio)
        verify([video, audio])
        verify([video], False)
        for streams in ([], [video], [audio], [video, audio, audio],
                        [{**video, "nb_read_frames": "0"}, audio],
                        [{**video, "nb_read_frames": "4", "duration": ".5"}, audio],
                        [{**video, "avg_frame_rate": "4/1"}, audio],
                        [{**video, "width": 18}, audio],
                        [{**video, "pix_fmt": "yuv444p"}, audio],
                        [{**video, "codec_name": "vp9"}, audio],
                        [video, {**audio, "nb_read_frames": "N/A"}],
                        [video, {**audio, "codec_name": "opus"}]):
            with self.subTest(streams=streams), self.assertRaises(ValueError):
                verify(streams)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg unavailable")
    def test_cli_local_mock_export_and_network_reference_rejection(self):
        calls = []
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                calls.append(self.path); self.send_error(404)
            def log_message(self, *args): pass

        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, tempfile.TemporaryDirectory() as root:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            prev = Path.cwd()
            try:
                os.chdir(root)
                url = f"http://127.0.0.1:{server.server_port}/source.mp4"
                video = Path(url)
                video.parent.mkdir(parents=True)
                subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi",
                                "-i", "testsrc2=s=64x48:r=8:d=1", "-f", "lavfi",
                                "-i", "sine=frequency=440:duration=1", "-c:v", "libx264",
                                "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
                                str(video.resolve())], check=True, timeout=30)
                model = Path("model.onnx")
                model.write_bytes(b"mock")
                fake_ort = SimpleNamespace(InferenceSession=lambda *a, **k: Session())
                def run(source, target):
                    with patch.dict(sys.modules, {"onnxruntime": fake_ort}), patch.object(
                            sys, "argv", ["super-resolution.py", str(source), str(model), str(target),
                                          "--fps", "8", "--input-edge", "16"]):
                        m.main()
                target = Path("enhanced.mp4")
                run(video, target)
                m.verify_output(target.resolve(), 16, 12, 8, 1, 8, True)
                original = target.read_bytes()
                with self.assertRaises(SystemExit):
                    run(video, target)
                self.assertEqual(target.read_bytes(), original)

                dangling = Path("dangling.mp4")
                dangling.symlink_to(Path("absent.mp4"))
                with self.assertRaises(SystemExit):
                    run(video, dangling)
                self.assertTrue(dangling.is_symlink())
                self.assertFalse(Path("absent.mp4").exists())
                for name, body in {
                        "playlist.mp4": f"#EXTM3U\n#EXTINF:1,\n{url}\n#EXT-X-ENDLIST\n",
                        "concat.mp4": f"ffconcat version 1.0\nfile '{url}'\n",
                        "empty.mp4": "",
                }.items():
                    path = Path(name)
                    path.write_text(body)
                    bad_target = Path("rejected.mp4")
                    with self.assertRaises(SystemExit) as cm:
                        run(path, bad_target)
                    self.assertEqual(cm.exception.code, 1)
                    self.assertFalse(bad_target.exists())
                self.assertEqual(calls, [])
            finally:
                os.chdir(prev)
                server.shutdown()
                worker.join(timeout=5)

if __name__ == "__main__":
    unittest.main()
