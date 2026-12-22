"""Generates narration WAVs with Kokoro (local neural TTS). Usage: python tts.py [voice] [speed]"""
import json, sys, pathlib
import soundfile as sf
from kokoro_onnx import Kokoro

here = pathlib.Path(__file__).parent
voice = sys.argv[1] if len(sys.argv) > 1 else "af_heart"
speed = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
k = Kokoro(str(here / ".tts/models/kokoro-v1.0.onnx"), str(here / ".tts/models/voices-v1.0.bin"))
out = here / "out"
out.mkdir(exist_ok=True)
for key, text in json.loads((here / "narration.json").read_text()).items():
    samples, sr = k.create(text, voice=voice, speed=speed, lang="en-us")
    sf.write(out / f"{key}.wav", samples, sr)
    print(key, round(len(samples) / sr, 1), "s")
