"""Compile the C parts of Zero.

    python -m pip install ziglang          (a C compiler that needs no setup, also on Windows)
    python -m zero.fast.build              the player for the browser, web/frontend/public/zero/zero.wasm

The trainer is built with gcc or clang, see selfplay.c.
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "web", "frontend", "public", "zero", "zero.wasm")

if __name__ == "__main__":
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    subprocess.run([sys.executable, "-m", "ziglang", "cc", "--target=wasm32-wasi", "-mexec-model=reactor", "-O3", "-ffast-math",
                    "-msimd128", "-s", "-Wl,--export-memory", "-Wl,--export-dynamic", os.path.join(HERE, "play.c"), "-o", OUT], check=True)
    print(os.path.normpath(OUT), os.path.getsize(OUT), "bytes")
