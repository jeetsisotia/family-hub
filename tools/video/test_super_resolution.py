import importlib.util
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

if __name__ == "__main__":
    unittest.main()
