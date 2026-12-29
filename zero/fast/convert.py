"""Turn a network written by selfplay.c into a version the Python player can load.

    python -m zero.fast.convert net_00100.bin zero/generations/gen_0100.npz
"""
import sys

import numpy as np

from zero.net import FEATURES, POLICY, Net

H1, H2 = 512, 128


def convert(src):
    raw, at = np.fromfile(src, np.float32), 0
    net = Net(H1, H2)
    for name, shape in (("E", (FEATURES, H1)), ("b1", (H1,)), ("W", (H2, H1)), ("b2", (H2,)), ("P", (POLICY, H2)),
                        ("bp", (POLICY,)), ("V", (H2,)), ("bv", (1,))):
        n = int(np.prod(shape))
        part, at = raw[at:at + n].reshape(shape), at + n
        net.p[name] = (part[:, None] if name == "V" else part.T if name in ("W", "P") else part).copy()
    assert at == len(raw)
    return net


if __name__ == "__main__":
    convert(sys.argv[1]).save(sys.argv[2])
