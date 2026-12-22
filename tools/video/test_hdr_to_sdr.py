import importlib.util
from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile
import unittest

spec=importlib.util.spec_from_file_location("hdr_to_sdr",Path(__file__).with_name("hdr-to-sdr.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class HDRTests(unittest.TestCase):
    def test_metadata_gate(self):
        v={"color_transfer":"smpte2084","color_primaries":"bt2020","color_space":"bt2020nc","color_range":"tv","width":1920,"height":1080}
        self.assertIn("transferin=smpte2084",m.hdr_filter(v,1000,"hable",1280))
        self.assertIn("w=1280:h=720",m.hdr_filter(v,1000,"hable",1280))
        self.assertIn("transferin=arib-std-b67",m.hdr_filter({**v,"color_transfer":"arib-std-b67"},1000,"mobius",1280))
        for bad in ({**v,"color_transfer":"bt709"},{**v,"color_range":"unknown"},{**v,"color_primaries":"bt709"}):
            with self.assertRaises(ValueError):m.hdr_filter(bad,1000,"hable",1280)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"FFmpeg unavailable")
    def test_synthetic_tagged_pq_and_hlg_conversion_with_audio(self):
        filters=subprocess.check_output(["ffmpeg","-hide_banner","-filters"],stderr=subprocess.STDOUT,text=True)
        if "zscale " not in filters or "tonemap " not in filters:
            self.skipTest("zscale/tonemap filter unavailable")
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for trc in ("smpte2084","arib-std-b67"):
                source=root/f"{trc}.mp4";target=root/f"{trc}-sdr.mp4"
                subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-f","lavfi","-i","testsrc2=s=128x72:r=12:d=1","-f","lavfi","-i","sine=frequency=440:duration=1",
                    "-vf",f"setparams=range=limited:color_primaries=bt2020:color_trc={trc}:colorspace=bt2020nc","-c:v","libx264","-x264-params",f"colorprim=bt2020:transfer={trc}:colormatrix=bt2020nc","-pix_fmt","yuv420p",
                    "-color_primaries","bt2020","-color_trc",trc,"-colorspace","bt2020nc","-color_range","tv","-c:a","aac","-shortest",str(source)],check=True,timeout=30)
                subprocess.run([sys.executable,str(Path(__file__).with_name("hdr-to-sdr.py")),str(source),str(target),"--edge","128"],check=True,timeout=60,capture_output=True)
                info=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(target)],timeout=30))
                v=next(s for s in info["streams"] if s["codec_type"]=="video")
                self.assertEqual((v["width"],v["height"]),(128,72))
                self.assertEqual((v["color_primaries"],v["color_transfer"],v["color_space"],v["color_range"]),("bt709","bt709","bt709","tv"))
                self.assertTrue(any(s["codec_type"]=="audio" for s in info["streams"]))

if __name__=="__main__":
    unittest.main()
