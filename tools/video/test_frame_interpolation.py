import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
import json
import os
import shutil
import subprocess
import sys
import tempfile
import numpy as np

spec = importlib.util.spec_from_file_location("frame_interpolation", Path(__file__).with_name("frame-interpolation.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class Session:
    def get_inputs(self): return [SimpleNamespace(name="a", type="tensor(float)", shape=[1,3,8,8]),SimpleNamespace(name="b",type="tensor(float)",shape=[1,3,8,8])]
    def get_outputs(self): return [SimpleNamespace(name="mid")]
    def run(self,names,inputs): return [(inputs["a"]+inputs["b"])*.5]

class InterpolationTests(unittest.TestCase):
    def test_midpoint_and_recursive_quarters(self):
        s=Session();a=np.full((8,8,3),40,np.uint8);b=np.full((8,8,3),100,np.uint8)
        self.assertEqual(m.interpolation_input_size(s,16,8,480),(8,8,8,4,0,2))
        result=m.between(a,b,4,lambda x,y:m.midpoint(s,x,y))
        self.assertEqual([int(f[0,0,0]) for f in result],[55,70,85])
    def test_scene_cut_holds_left_without_running_model(self):
        a=np.zeros((8,8,3),np.uint8);b=np.full_like(a,255)
        r=m.between(a,b,4,lambda *_:self.fail("must not interpolate across cut"))
        self.assertEqual(len(r),3);self.assertTrue(all(f is a for f in r))
    def test_audio_and_bad_model_output(self):
        self.assertEqual(m.audio_tempo(4),"atempo=0.5,atempo=0.5")
        class Bad(Session):
            def run(self,*_): return [np.zeros((1,3,2,2))]
        a=np.zeros((8,8,3),np.uint8)
        with self.assertRaises(ValueError):m.midpoint(Bad(),a,a)


    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg is unavailable")
    def test_motion_compensation_and_mock_model_mp4_with_audio(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);video=root/"input.mp4";model=root/"model.onnx";model.touch()
            runtime=root/"onnxruntime.py"
            runtime.write_text('''from types import SimpleNamespace
class InferenceSession:
 def __init__(self,*args,**kwargs): pass
 def get_inputs(self): return [SimpleNamespace(name=n,type="tensor(float)",shape=[1,3,"height","width"]) for n in ["a","b"]]
 def get_outputs(self): return [SimpleNamespace(name="output")]
 def run(self,names,inputs): return [(inputs["a"]+inputs["b"])*.5]
''')
            subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-f","lavfi","-i","testsrc2=s=128x72:r=12:d=1","-f","lavfi","-i","sine=frequency=440:duration=1","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-shortest",str(video)],check=True,timeout=30)
            env={**os.environ,"PYTHONPATH":str(root)}
            for args,factor,fps in [(["--motion-compensated","--denoise"],2,12),(["--model",str(model)],4,24)]:
                output=root/f"output-{factor}.mp4"
                subprocess.run([sys.executable,str(Path(__file__).with_name("frame-interpolation.py")),str(video),str(output),*args,"--slow","2","--factor",str(factor),"--fps","12","--edge","128"],check=True,timeout=60,env=env,capture_output=True)
                info=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(output)],timeout=30))
                v=next(s for s in info["streams"] if s["codec_type"]=="video");a=next(s for s in info["streams"] if s["codec_type"]=="audio")
                self.assertEqual(v["avg_frame_rate"],f"{fps}/1")
                self.assertEqual(int(v["nb_frames"]),fps*2)
                self.assertAlmostEqual(float(v["duration"]),2,places=2)
                self.assertLess(abs(float(a["duration"])-2),.13)

if __name__=="__main__":
    unittest.main()
