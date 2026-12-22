# W43 local semantic matte generation
The in-browser **Generate subject cutout** tool is a seeded color/contrast method. It is not a semantic model. For actual neural-network segmentation, generate alpha mattes offline using a locally installed, trusted ONNX segmentation model and import the resulting JSON in Video Studio.

Install NumPy and ONNX Runtime in your own Python environment; install FFmpeg and FFprobe separately. Supply a local model (not bundled), and consult its model card for input normalization, output tensor name, and class IDs.

```sh
python tools/video/semantic-matte.py input.mp4 person-segmentation.onnx subject.json --classes 1 --frames 24
```

The example assumes an NCHW float32 RGB input and a foreground class ID of 1. The output must be NCHW logits (default) or probabilities (`--probabilities`). Use `--normalization unit` for RGB in [0,1], `signed` for [-1,1], or default ImageNet normalization. For multi-class logits, use the actual model's semantic class IDs (for example, `--classes 1,3` only if those IDs are appropriate). Binary models use class 1. There is no network download or upload in the helper. Use only models from trusted sources.

Select the corresponding original video clip in the editor, import **AI matte JSON** under Subject cutout & mask refinement, choose a replacement background if desired, and review the sampled mask. Times are original source seconds, not project timeline seconds. The format supports up to 32 alpha grids at 64×64 or smaller; interpolation and manual brush edits can improve results, but this is not per-frame high-resolution segmentation. The exported video remains opaque.

Tests: `python tools/video/test_semantic_matte.py` (synthetic logits and a mock model session). Full ONNX inference requires a real compatible model and runtime.
