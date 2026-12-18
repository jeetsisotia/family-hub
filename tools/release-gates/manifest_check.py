"""Fail-closed reading of an APK's AndroidManifest.xml (REL-1, QA GATE-3/GATE-4).

Two independent readers:
  * apk_manifest_flags: parses the binary XML (AXML) in the APK directly; no external tool.
  * run_aapt2_xmltree / aapt2_debuggable: `aapt2 dump xmltree` text, both output styles
    (`=(type 0x12)0xffffffff` and `=true`), rejecting a failed command, empty output, a missing manifest/application
    element or an unrecognised debuggable value.
Anything not positively understood raises ManifestError; the gate treats that as a failure."""
import re, struct, subprocess, zipfile


class ManifestError(Exception):
    pass


RES_XML, RES_STRING_POOL, RES_RESMAP, RES_START_ELEMENT = 0x0003, 0x0001, 0x0180, 0x0102
ANDROID_DEBUGGABLE, ANDROID_CLEARTEXT, ANDROID_NSC = 0x0101000F, 0x010104EC, 0x01010527


def _strings(data, off):
    size = struct.unpack_from("<I", data, off + 4)[0]
    count, _styles, flags, str_start = struct.unpack_from("<IIII", data, off + 8)
    if count > 100000 or off + size > len(data): raise ManifestError("string pool out of range")
    utf8 = bool(flags & 0x100)
    offs = struct.unpack_from("<%dI" % count, data, off + 28)
    out = []
    base = off + str_start
    for o in offs:
        p = base + o
        try:
            if utf8:
                n = data[p]; p += 1 if n < 0x80 else 2
                l = data[p]; p += 1
                if l & 0x80: l = ((l & 0x7F) << 8) | data[p]; p += 1
                out.append(data[p:p + l].decode("utf-8", "replace"))
            else:
                n = struct.unpack_from("<H", data, p)[0]; p += 2
                if n & 0x8000: n = ((n & 0x7FFF) << 16) | struct.unpack_from("<H", data, p)[0]; p += 2
                out.append(data[p:p + 2 * n].decode("utf-16le", "replace"))
        except (IndexError, struct.error):
            raise ManifestError("string pool entry unreadable")
    return out


def parse_axml(data):
    """Returns {'package': str, 'application': {attr_name: value}} from a binary manifest. Raises ManifestError."""
    if not data or len(data) < 8: raise ManifestError("empty manifest")
    typ, hsz, size = struct.unpack_from("<HHI", data, 0)
    if typ != RES_XML or size > len(data): raise ManifestError("not a binary XML manifest")
    pos, strings, resmap = hsz, None, []
    manifest, app = None, None
    while pos + 8 <= len(data):
        ctype, chsz, csize = struct.unpack_from("<HHI", data, pos)
        if csize < 8 or pos + csize > len(data): raise ManifestError("corrupt chunk")
        if ctype == RES_STRING_POOL: strings = _strings(data, pos)
        elif ctype == RES_RESMAP: resmap = list(struct.unpack_from("<%dI" % ((csize - chsz) // 4), data, pos + chsz))
        elif ctype == RES_START_ELEMENT:
            if strings is None: raise ManifestError("element before string pool")
            ns, name = struct.unpack_from("<ii", data, pos + 16)
            astart, asize, acount = struct.unpack_from("<HHH", data, pos + 24)
            # Android requires exactly this layout; anything else could hide an attribute from this reader (fail closed).
            if astart != 20 or asize != 20 or csize != 16 + astart + acount * asize:
                raise ManifestError("element attribute table is inconsistent")
            if not 0 <= name < len(strings): raise ManifestError("element name index outside the string pool")  # GATE-8
            ename = strings[name]
            attrs = {}
            for i in range(acount):
                a = pos + 16 + astart + i * asize
                ans, aname, raw, vsize, _res0, vtype, vdata = struct.unpack_from("<iiiHBBI", data, a)
                if not 0 <= aname < len(strings): raise ManifestError("attribute name index outside the string pool")  # GATE-8
                nm = strings[aname]
                rid = resmap[aname] if aname < len(resmap) else 0
                if vtype == 0x12: val = vdata != 0                     # boolean
                elif vtype == 0x03: val = strings[raw] if 0 <= raw < len(strings) else None
                else: val = ("raw", vtype, vdata)
                attrs[nm] = (val, rid)
            if ename == "manifest" and manifest is None: manifest = attrs
            if ename == "application" and app is None: app = attrs
        pos += csize
    if manifest is None or app is None: raise ManifestError("no manifest or application element found")
    pkg = manifest.get("package", (None, 0))[0]
    if not isinstance(pkg, str) or not pkg: raise ManifestError("manifest has no package")
    return {"package": pkg, "application": app}


def _flag(app, name, rid):
    """Look the attribute up by RESOURCE ID (what Android does), not by its name string (GATE-7).
    True/False when present as a boolean, None when absent. The name and the id must agree: an attribute that has the
    id but another name, or the name but another id, is a malformed manifest -> ManifestError (fail closed)."""
    found = []
    for nm, (val, got) in app.items():
        if got == rid and nm != name: raise ManifestError(f"attribute with resource id {rid:#x} is named {nm!r}, expected {name!r}")
        if nm == name and got not in (0, rid): raise ManifestError(f"attribute {name} has an unexpected resource id {got:#x}")
        if got == rid or (nm == name and got == 0): found.append(val)
    if not found: return None
    if len(found) > 1: raise ManifestError(f"attribute {name} appears more than once")
    if isinstance(found[0], bool): return found[0]
    raise ManifestError(f"attribute {name} is not a boolean")


def _has(app, name, rid):
    for nm, (_val, got) in app.items():
        if got == rid and nm != name: raise ManifestError(f"attribute with resource id {rid:#x} is named {nm!r}, expected {name!r}")
    return any(got == rid or nm == name for nm, (_v, got) in app.items())


def apk_manifest_flags(apk):
    try:
        with zipfile.ZipFile(apk) as z:
            data = z.read("AndroidManifest.xml")
    except (OSError, KeyError, zipfile.BadZipFile) as e:
        raise ManifestError(f"cannot read AndroidManifest.xml from {apk}: {e}")
    try:
        m = parse_axml(data)
    except ManifestError:
        raise
    except (struct.error, IndexError, ValueError, OverflowError, MemoryError, UnicodeError, KeyError, TypeError) as e:
        raise ManifestError(f"malformed manifest ({type(e).__name__}: {e})")   # GATE-6
    app = m["application"]
    debuggable = _flag(app, "debuggable", ANDROID_DEBUGGABLE)
    return {"package": m["package"], "debuggable": bool(debuggable) if debuggable is not None else False,
            "cleartext": bool(_flag(app, "usesCleartextTraffic", ANDROID_CLEARTEXT)),
            "network_security_config": _has(app, "networkSecurityConfig", ANDROID_NSC)}


def run_aapt2_xmltree(aapt2, apk):
    r = subprocess.run([aapt2, "dump", "xmltree", "--file", "AndroidManifest.xml", apk], capture_output=True, text=True)
    if r.returncode != 0: raise ManifestError(f"aapt2 exited with {r.returncode}: {r.stderr.strip()[:200]}")
    return r.stdout


def aapt2_debuggable(text):
    """True / False from `aapt2 dump xmltree` text; raises ManifestError for empty, malformed or unrecognised output."""
    if not text or not text.strip(): raise ManifestError("aapt2 produced no output")
    if not re.search(r"^\s*E: manifest\b", text, re.M) or not re.search(r"^\s*E: application\b", text, re.M):
        raise ManifestError("aapt2 output has no manifest and application element")
    # only the application element's own attributes count
    m = re.search(r"^(\s*)E: application\b.*?(?=^\1E: |\Z)", text, re.M | re.S)
    block = m.group(0) if m else ""
    # attributes appear before child elements: cut at the first child
    head = re.split(r"^\s{%d}E: " % (len(m.group(1)) + 2), block, maxsplit=1, flags=re.M)[0] if m else ""
    hits = re.findall(r"android:debuggable\(0x0101000f\)=(.+?)[ \t]*(?:\(Raw:.*)?$", head, re.M)
    if not hits: return False
    if len(hits) > 1: raise ManifestError("debuggable appears more than once")
    v = hits[0].lower().strip()
    if v in ("true", "(type 0x12)0xffffffff", "0xffffffff", "(type 0x12)0x1"): return True
    if v in ("false", "(type 0x12)0x0", "0x0"): return False
    raise ManifestError(f"unrecognised debuggable value {hits[0]!r}")
