import { recordDateInput, recordDateToMillis } from "./record-catalog.mjs";

// A stored ZIP archive is sufficient for the three small UTF-8 parts in a Word document.
const encoder = new TextEncoder();
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const documentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

function archive(parts) {
  const entries = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const [path, content] of parts) {
    const name = encoder.encode(path), data = encoder.encode(content);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 0x21, true); // 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    entries.push(local, name, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 0x21, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    directory.push(central, name);
    offset += local.byteLength + name.length + data.length;
    directorySize += central.byteLength + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, parts.length, true);
  end.setUint16(10, parts.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...entries, ...directory, end], { type: documentType });
}

function paragraph(text, bold = false) {
  const clean = String(text).replace(/[^\u0009\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const runs = clean.split("\t").map(value => '<w:t xml:space="preserve">' + value + "</w:t>").join("<w:tab/>");
  return "<w:p><w:r>" + (bold ? "<w:rPr><w:b/></w:rPr>" : "") + runs + "</w:r></w:p>";
}

function formatDate(value) {
  return recordDateInput(recordDateToMillis(value?.toMillis?.() ?? value));
}

export function meetingDocument(record) {
  if (record?.type !== "meeting_note" || record.isDeleted) throw new Error("This meeting note is unavailable.");
  const paragraphs = [];
  const append = (text, bold) => {
    for (const line of String(text).split(/\r\n|\r|\n/)) paragraphs.push(paragraph(line, bold));
  };
  append(record.title || "Meeting notes", true);
  for (const [label, value] of [
    ["Date", formatDate(record.dateMillis)], ["Time", record.time], ["Attendees", record.attendees],
    ["Notes", record.notes], ["Action items", record.actions], ["Follow up", formatDate(record.followUpMillis)]
  ]) {
    if (typeof value !== "string" || !value.trim()) continue;
    append(label, true);
    append(value);
  }
  return archive([
    ["[Content_Types].xml", xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="' + documentType + '.main+xml"/></Types>'],
    ["_rels/.rels", xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + office + '/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml", xml + '<w:document xmlns:w="' + word + '"><w:body>' + paragraphs.join("") + '<w:sectPr/></w:body></w:document>']
  ]);
}
