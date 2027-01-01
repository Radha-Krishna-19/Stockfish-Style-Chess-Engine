"""Build engine/data/endgames/*.gz with tools/endgames.c (needs `pip install ziglang`, or a C compiler as CC)."""
import gzip
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CC = [os.environ["CC"]] if os.environ.get("CC") else [sys.executable, "-m", "ziglang", "cc"]

if __name__ == "__main__":
    exe = os.path.join(tempfile.mkdtemp(), "endgames.exe")
    subprocess.run([*CC, "-O2", os.path.join(ROOT, "tools", "endgames.c"), "-o", exe], check=True)
    for kind in ("Q", "R", "BB", "BN", "NN"):
        data = subprocess.run([exe, kind], check=True, stdout=subprocess.PIPE).stdout
        with open(os.path.join(ROOT, "engine", "data", "endgames", kind.lower() + ".gz"), "wb") as f:
            f.write(gzip.compress(data, 9, mtime=0))
