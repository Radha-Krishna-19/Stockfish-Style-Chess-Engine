#!/usr/bin/env python3
"""
Engine entry point speaking the UCI-lite protocol over stdin/stdout (see
engine/protocol.py). This is what the pygame UI launches as a subprocess --
run it directly and type UCI commands by hand to drive the engine without
any UI at all.
"""
from engine.protocol import main

if __name__ == '__main__':
    main()
