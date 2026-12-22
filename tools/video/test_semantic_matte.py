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
import numpy as np

spec = importlib.util.spec_from_file_location("semantic_matte", Path(__file__).with_name("semantic-matte.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class MatteTests(unittest.TestCase):
    def test_selected_classes_and_binary(self):
        logits = np.array([[[[5, -5]], [[-5, 5]]]], np.float32)
        alpha = m.alpha_from_output(logits, [1])
        self.assertLess(alpha[0, 0], .001)
        self.assertGreater(alpha[0, 1], .999)
        np.testing.assert_array_equal(m.alpha_from_output(np.array([[[[0, 1]]]]), [1], True), [[0, 1]])
        with self.assertRaises(ValueError):
            m.alpha_from_output(logits, [2])

    def test_generation_contract_with_mock_model(self):
        class Session:
            def get_inputs(self):
                return [SimpleNamespace(name="image", type="tensor(float)", shape=[1, 3, 16, 16])]
            def get_outputs(self):
                return [SimpleNamespace(name="output")]
            def run(self, names, inputs):
                assert names == ["output"]
                assert inputs["image"].shape == (1, 3, 16, 16)
                assert inputs["image"].dtype == np.float32
                return [np.full((1, 1, 2, 2), 1, dtype=np.float32)]
        result = m.generate(Session(), lambda t, w, h: np.zeros((h,w,3), np.uint8), [.25, .75], 4, 4, [1], "imagenet", True, 256)
        self.assertEqual(result["schema"], "sarah-subject-matte-v1")
        self.assertEqual(result["frames"], [{"time": .25, "alpha": "ff" * 16}, {"time": .75, "alpha": "ff" * 16}])
        result = m.generate(Session(), lambda t, w, h: np.zeros((h,w,3), np.uint8), [.25], 128, 72, [1], "unit", True, 256)
        self.assertEqual(result["schema"], "sarah-subject-matte-v2")
        self.assertEqual(len(result["frames"][0]["alpha"]), 128 * 72 * 2)


    def test_publish_matte_validates_and_never_clobbers(self):
        good = {"schema": "sarah-subject-matte-v1", "width": 4, "height": 4,
                "frames": [{"time": .25, "alpha": "ff" * 16}]}
        with tempfile.TemporaryDirectory() as root:
            target = Path(root) / "matte.json"
            for bad in (
                    {**good, "frames": []},
                    {**good, "frames": [{"time": .25, "alpha": "zz" * 16}]},
                    {**good, "frames": [{"time": .5, "alpha": "ff" * 16}]},
                    {**good, "schema": "unexpected"}):
                with self.assertRaises(ValueError):
                    m.publish_matte(bad, target, 4, 4, [.25])
                self.assertFalse(target.exists())
            duplicate = {**good, "frames": good["frames"] * 2}
            with self.assertRaises(ValueError):
                m.publish_matte(duplicate, target, 4, 4, [.25, .25])
            target.write_text("sentinel")
            with self.assertRaises(FileExistsError):
                m.publish_matte(good, target, 4, 4, [.25])
            self.assertEqual(target.read_text(), "sentinel")
            target.unlink()
            target.symlink_to(Path(root) / "missing.json")
            with self.assertRaises(FileExistsError):
                m.publish_matte(good, target, 4, 4, [.25])
            self.assertTrue(target.is_symlink())
            self.assertFalse((Path(root) / "missing.json").exists())
            target.unlink()
            m.publish_matte(good, target, 4, 4, [.25])
            self.assertEqual(json.loads(target.read_text()), good)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg unavailable")
    def test_cli_local_media_and_url_shaped_path_rejects_references(self):
        class Session:
            def get_inputs(self):
                return [SimpleNamespace(name="image", type="tensor(float)", shape=[1, 3, 16, 16])]
            def get_outputs(self): return [SimpleNamespace(name="output")]
            def run(self, names, inputs):
                return [np.ones((1, 1, 2, 2), np.float32)]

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
                # Path normalizes the URL-looking string to a real relative
                # local file; old ffprobe interpreted it as a network URL.
                video = Path(url)
                video.parent.mkdir(parents=True)
                subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi",
                                "-i", "testsrc2=s=64x48:r=8:d=1", "-c:v", "libx264",
                                "-pix_fmt", "yuv420p", str(video.resolve())],
                               check=True, timeout=30)
                model = Path("model.onnx")
                model.write_bytes(b"mock")
                fake_ort = SimpleNamespace(InferenceSession=lambda *a, **k: Session())
                def run(source, target):
                    with patch.dict(sys.modules, {"onnxruntime": fake_ort}), patch.object(
                            sys, "argv", ["semantic-matte.py", str(source), str(model), str(target),
                                          "--frames", "2", "--probabilities"]):
                        m.main()
                target = Path("matte.json")
                run(video, target)
                matte = json.loads(target.read_text())
                self.assertEqual(matte["schema"], "sarah-subject-matte-v1")
                self.assertEqual([frame["time"] for frame in matte["frames"]], [.25, .75])
                self.assertTrue(all(frame["alpha"] == "ff" * (64 * 48) for frame in matte["frames"]))
                original = target.read_bytes()
                with self.assertRaises(SystemExit):
                    run(video, target)
                self.assertEqual(target.read_bytes(), original)

                for name, body in {
                        "playlist.mp4": f"#EXTM3U\n#EXTINF:1,\n{url}\n#EXT-X-ENDLIST\n",
                        "concat.mp4": f"ffconcat version 1.0\nfile '{url}'\n",
                        "empty.mp4": "",
                }.items():
                    path = Path(name)
                    path.write_text(body)
                    bad_target = Path("rejected.json")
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
