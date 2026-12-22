# W43 local semantic matte generation
The in-browser **Generate subject cutout** tool is a seeded color/contrast method. It is not a semantic model. For actual neural-network segmentation, generate alpha mattes offline using a locally installed, trusted ONNX segmentation model and import the resulting JSON in Video Studio.

Install NumPy and ONNX Runtime in your own Python environment; install FFmpeg and FFprobe separately. Supply a local model (not bundled), and consult its model card for input normalization, output tensor name, and class IDs.

```sh
python tools/video/semantic-matte.py input.mp4 person-segmentation.onnx subject.json --classes 1 --frames 24
```

The example assumes an NCHW float32 RGB input and a foreground class ID of 1. The output must be NCHW logits (default) or probabilities (`--probabilities`). Use `--normalization unit` for RGB in [0,1], `signed` for [-1,1], or default ImageNet normalization. For multi-class logits, use the actual model's semantic class IDs (for example, `--classes 1,3` only if those IDs are appropriate). Binary models use class 1. There is no network download or upload in the helper. Use only models from trusted sources.

Select the corresponding original video clip in the editor, import **AI matte JSON** under Subject cutout & mask refinement, choose a replacement background if desired, and review the sampled mask. Times are original source seconds, not project timeline seconds. The format supports up to 32 alpha grids at 64×64 or smaller; interpolation and manual brush edits can improve results, but this is not per-frame high-resolution segmentation. The exported video remains opaque.

Tests: `python tools/video/test_semantic_matte.py` (synthetic logits and a mock model session). Full ONNX inference requires a real compatible model and runtime.

## W44 larger mattes and in-browser inference

For a larger ONNX-generated matte, specify `--matte-edge 128 --frames 16`. This emits v2 JSON, with up to 128 cells on the longest edge and 16 sampled frames (not full source resolution or per-frame masks). The editor's linear, nearest, and motion-aligned interpolation options are non-destructive. Motion alignment estimates centroid translation; it is not optical flow. Large matte projects remain subject to the draft file size limit.

The editor also supports **local neural segmentation**, a small data-only convolution network format that runs in the browser without loading model code or sending media over the network. A compatible trained model is required; no trained general-purpose segmentation model is bundled. Format:

```json
{"schema":"sarah-matte-network-v1","layers":[{"channels":1,"kernel":1,"weights":[10,-10,0],"bias":[0]}]}
```

This example is a **synthetic red-versus-green test classifier**, not a person or object recognition model. To use your own trained network, export 1–4 sequential convolution layers (1×1 or 3×3, zero padding, stride 1, 1–8 output channels), RGB input scaled to [0,1], ReLU after intermediate layers, one final output logit channel. Flatten weights in output/input/kernel-y/kernel-x order. Bias and weight values must be finite and between -32 and 32. The editor applies sigmoid to the output logit. WebGPU compute is optional and falls back to CPU; rendered mattes use the existing WebGL/Canvas compositor. Models are not saved in draft files, only the generated alpha frames.

Object repair uses local surrounding-pixel diffusion in a small output-space grid. It preserves unmasked content and is appropriate for small objects against fairly uniform backgrounds. It is not generative inpainting, and complex texture, large holes, and temporally consistent detail reconstruction require a specialized model.
