import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { meetingDocument } from "../../web/meeting-docx.mjs";

const note = {
  type: "meeting_note", title: "  नमस्ते & <meeting> 🪷  ", notes: "First\tline\r\n\nNext\u0001line",
  dateMillis: "2026-12-02", time: "15:30", attendees: "Alice & Bob", actions: "One\rTwo",
  followUpMillis: { toMillis: () => new Date(2026, 11, 5, 12).getTime() },
  createdByUid: "owner-id", internal: "do not export"
};
const file = meetingDocument(note);
assert.equal(file.type, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
const paragraphs = JSON.parse(execFileSync("python3", ["-c", `
import io, json, sys, zipfile
import xml.etree.ElementTree as ET
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as doc:
    assert doc.testzip() is None
    assert set(doc.namelist()) == {"[Content_Types].xml", "_rels/.rels", "word/document.xml"}
    types = ET.fromstring(doc.read("[Content_Types].xml"))
    rel = ET.fromstring(doc.read("_rels/.rels"))[0]
    assert rel.attrib["Type"].endswith("/officeDocument")
    doc_path = rel.attrib["Target"]
    assert any(e.get("PartName") == "/" + doc_path and e.get("ContentType") ==
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml" for e in types)
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    root = ET.fromstring(doc.read(doc_path))
    print(json.dumps(["".join(e.text or "" if e.tag == ns + "t" else "\\t"
      for e in p.iter() if e.tag in (ns + "t", ns + "tab")) for p in root.iter(ns + "p")]))
`], { input: Buffer.from(await file.arrayBuffer()), encoding: "utf8" }));
assert.deepEqual(paragraphs, [
  note.title, "Date", "2026-12-02", "Time", "15:30", "Attendees", note.attendees, "Notes",
  "First\tline", "", "Nextline", "Action items", "One", "Two", "Follow up", "2026-12-05"
]);
assert.throws(() => meetingDocument({ ...note, isDeleted: true }));
assert.throws(() => meetingDocument({ ...note, type: "task" }));
console.log("Meeting DOCX passed independent ZIP/XML readback, date, Unicode and selected-field checks.");
