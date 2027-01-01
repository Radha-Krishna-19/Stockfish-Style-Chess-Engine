"""Build engine/data/rookpawn/*.xz with tools/rookpawn.c (needs a C compiler as CC, or `pip install ziglang`). About a minute."""
import lzma
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CC = [os.environ["CC"]] if os.environ.get("CC") else [sys.executable, "-m", "ziglang", "cc"]

if __name__ == "__main__":
    tmp = tempfile.mkdtemp()
    exe, out = os.path.join(tmp, "rookpawn.exe"), os.path.join(tmp, "out")
    os.mkdir(out)
    subprocess.run([*CC, "-O3", os.path.join(ROOT, "tools", "rookpawn.c"), "-o", exe], check=True)
    for file in "0123":
        subprocess.run([exe, file, out], check=True)
    to = os.path.join(ROOT, "engine", "data", "rookpawn")
    os.makedirs(to, exist_ok=True)
    for name in sorted(os.listdir(out)):
        with open(os.path.join(out, name), "rb") as f, open(os.path.join(to, name + ".xz"), "wb") as g:
            g.write(lzma.compress(f.read(), preset=9 | lzma.PRESET_EXTREME))
