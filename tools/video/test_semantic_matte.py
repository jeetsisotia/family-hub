import importlib.util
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


if __name__ == "__main__":
    unittest.main()
