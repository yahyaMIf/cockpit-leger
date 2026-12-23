#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""L'image PPM écrite par dial_gl_check, en PNG : python3 outils/apercu.py entree.ppm sortie.png"""
import re, struct, sys, zlib

b = open(sys.argv[1], 'rb').read()
m = re.match(rb'P6\s+(\d+)\s+(\d+)\s+255\s', b)
l, h, d = int(m.group(1)), int(m.group(2)), b[m.end():]
assert len(d) == l * h * 3
bloc = lambda t, x: struct.pack('>I', len(x)) + t + x + struct.pack('>I', zlib.crc32(t + x))
lignes = b''.join(b'\0' + d[y * l * 3:(y + 1) * l * 3] for y in range(h))
open(sys.argv[2], 'wb').write(b'\x89PNG\r\n\x1a\n' + bloc(b'IHDR', struct.pack('>IIBBBBB', l, h, 8, 2, 0, 0, 0)) +
                              bloc(b'IDAT', zlib.compress(lignes, 9)) + bloc(b'IEND', b''))
print('%s : %d x %d' % (sys.argv[2], l, h))
