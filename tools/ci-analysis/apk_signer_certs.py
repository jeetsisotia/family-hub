#!/usr/bin/env python3
"""QA: print the SHA-256 of every signer certificate found in an APK's v2/v3 signing block (no Android SDK needed; read-only).
Usage: apk_signer_certs.py <apk> [<apk> ...]. Output: '<file>: scheme v2|v3 cert sha256 <hex>' lines. Exit 1 if no certificate can be read."""
import hashlib, struct, sys, zipfile

def block(apk):
    d = open(apk, "rb").read()
    i = d.rfind(b"PK\x05\x06")
    if i < 0: raise ValueError("no end of central directory")
    cd_off = struct.unpack_from("<I", d, i + 16)[0]
    if d[cd_off - 16:cd_off] != b"APK Sig Block 42": raise ValueError("no APK signing block (v1 only or unsigned)")
    size = struct.unpack_from("<Q", d, cd_off - 24)[0]
    return d[cd_off - size: cd_off - 24]   # the id-value pairs (after the leading 8-byte size field)

def lp(b, o):   # length-prefixed (uint32) field -> (value, next offset)
    n = struct.unpack_from("<I", b, o)[0]; return b[o + 4:o + 4 + n], o + 4 + n

def certs(apk):
    pairs = block(apk); o = 0; out = []
    while o + 12 <= len(pairs):
        ln = struct.unpack_from("<Q", pairs, o)[0]; pid = struct.unpack_from("<I", pairs, o + 8)[0]; val = pairs[o + 12:o + 8 + ln]; o += 8 + ln
        if pid not in (0x7109871a, 0xf05368c0): continue            # v2, v3
        signers, _ = lp(val, 0); so = 0
        while so < len(signers):
            signer, so = lp(signers, so)
            signed, _ = lp(signer, 0)
            if pid == 0x7109871a: _digests, p = lp(signed, 0); cl, p = lp(signed, p)
            else: _digests, p = lp(signed, 0); cl, p = lp(signed, p)
            co = 0
            while co < len(cl):
                c, co = lp(cl, co); out.append(("v2" if pid == 0x7109871a else "v3", hashlib.sha256(c).hexdigest()))
    return out

bad = 0
for a in sys.argv[1:]:
    try:
        r = certs(a)
        if not r: raise ValueError("no certificate found")
        for s, h in r: print(f"{a}: scheme {s} cert sha256 {h}")
    except Exception as e:
        print(f"{a}: ERROR {e}"); bad = 1
sys.exit(bad)
