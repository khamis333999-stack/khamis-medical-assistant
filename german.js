const TEXT_LIMIT = 20000;
const PDF_LIMIT = 8000000;

async function readMedicalFile(file) {
  const name = file.name || "";
  const mime = file.type || "";
  let text = "";
  try {
    if (mime.startsWith("text/") || /\.(txt|csv|xml|html?|md)$/i.test(name)) {
      text = await file.text();
    } else if (mime === "application/pdf" || /\.pdf$/i.test(name)) {
      text = await extractPdfText(await file.arrayBuffer());
    }
  } catch (error) {
    console.error(error);
    text = "";
  }
  text = cleanText(text).slice(0, TEXT_LIMIT);
  const parsed = parseGermanMedical(text);
  return { text, german: parsed.german, parsed };
}

function cleanText(value) {
  return String(value || "")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseGermanMedical(text) {
  const empty = {
    german: false,
    kind: "",
    patient: "",
    birthDate: "",
    docDate: "",
    doctor: "",
    facility: "",
    diagnosis: "",
    medications: "",
  };
  if (!text) return empty;
  const cues = text.match(/[äöüÄÖÜß]|befund|patient|labor|arzt|verordnung|geburt|blut/gi);
  const german = (cues || []).length >= 2;
  const patient = field(text, "Patient(?:enname)?");
  const birthRaw = field(text, "Geburtsdatum|Geb\\.");
  const docRaw = field(text, "Untersuchungsdatum|Befunddatum|Entlassungsdatum|Datum");
  const doctor = field(text, "Arzt|Ärztin|Aerztin|Behandler");
  const facility = field(text, "Labor|Praxis|Klinik|Krankenhaus|Institut");
  const diagnosis = field(text, "Diagnose|Beurteilung|Befund");
  const medications = medicationsFrom(text);
  return {
    german,
    kind: documentKind(text),
    patient,
    birthDate: normalizeGermanDate(birthRaw),
    docDate: normalizeGermanDate(docRaw),
    doctor,
    facility,
    diagnosis,
    medications,
  };
}

function field(text, labels) {
  const match = text.match(
    new RegExp("(?:^|\\n)\\s*(?:" + labels + ")\\s*[:\\-]\\s*([^\\n]{1,160})", "i")
  );
  return match ? match[1].trim() : "";
}

function documentKind(text) {
  if (/rezept|verordnung|medikation/i.test(text)) return "وصفة";
  if (/röntgen|roentgen|sonographie|ultraschall|computertom|magnetresonanz|\bMRT\b|\bCT\b/i.test(text)) {
    return "أشعة";
  }
  if (/arztbrief|entlassungsbrief|anamnes/i.test(text)) return "تقرير";
  if (/labor|blutbild|hämatolog|hamatolog|befund/i.test(text)) return "تحليل";
  return "";
}

function medicationsFrom(text) {
  const match = text.match(
    /(?:^|\n)\s*(?:Medikation|Verordnung|Rezept)\s*[:\-]?\s*([\s\S]{0,500})/i
  );
  if (!match) return "";
  const block = match[1]
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const lines = [];
  for (const line of block) {
    if (/^(diagnose|befund|beurteilung|patient|arzt)\b/i.test(line)) break;
    lines.push(line);
    if (lines.length === 6) break;
  }
  return lines.join(" · ");
}

function normalizeGermanDate(value) {
  const match = String(value || "").match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (!match) {
    const iso = String(value || "").match(/(\d{4})-(\d{2})-(\d{2})/);
    return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : "";
  }
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${year}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

async function extractPdfText(buffer) {
  const source = buffer.byteLength > PDF_LIMIT ? buffer.slice(0, PDF_LIMIT) : buffer;
  const bytes = new Uint8Array(source);
  const latin = new TextDecoder("iso-8859-1").decode(bytes);
  const parts = [];
  const marker = /stream\r?\n/g;
  let match;
  while ((match = marker.exec(latin)) && parts.join("").length < TEXT_LIMIT) {
    const start = match.index + match[0].length;
    const header = latin.slice(Math.max(0, match.index - 500), match.index);
    if (/\/Subtype\s*\/Image/.test(header)) continue;
    const lengthMatch = header.match(/\/Length\s+(\d+)/);
    let end = lengthMatch ? start + Number(lengthMatch[1]) : latin.indexOf("endstream", start);
    if (end < start) break;
    let data = bytes.subarray(start, Math.min(end, bytes.length));
    if (!lengthMatch) {
      if (data.length && data[data.length - 1] === 10) data = data.subarray(0, data.length - 1);
      if (data.length && data[data.length - 1] === 13) data = data.subarray(0, data.length - 1);
    }
    if (/\/FlateDecode/.test(header)) {
      if (typeof DecompressionStream === "undefined") continue;
      try {
        data = await inflateZlib(data);
      } catch (error) {
        console.error(error);
        continue;
      }
    } else if (/\/Filter/.test(header)) {
      continue;
    }
    const text = textFromPdfContent(new TextDecoder("iso-8859-1").decode(data));
    if (text.trim()) parts.push(text.trim());
    if (lengthMatch) marker.lastIndex = end;
  }
  return parts.join("\n");
}

async function inflateZlib(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function textFromPdfContent(src) {
  const lines = [];
  let current = [];
  const flush = () => {
    if (!current.length) return;
    lines.push(current.join(" ").replace(/[ \t]{2,}/g, " ").trim());
    current = [];
  };
  for (let i = 0; i < src.length; i++) {
    if (src.startsWith("T*", i) || src.startsWith("Td", i) || src.startsWith("TD", i)) {
      flush();
      continue;
    }
    if (src[i] === "(") {
      const parsed = readPdfLiteral(src, i);
      if (parsed && operatorAfter(src, parsed.end)) current.push(parsed.value);
      if (parsed) i = parsed.end - 1;
      continue;
    }
    if (src[i] === "<" && src[i + 1] !== "<") {
      const parsed = readPdfHex(src, i);
      if (parsed && operatorAfter(src, parsed.end)) current.push(parsed.value);
      if (parsed) i = parsed.end - 1;
    }
  }
  flush();
  return lines.filter(Boolean).join("\n");
}

function operatorAfter(src, index) {
  const rest = src.slice(index, index + 24);
  if (/^\s*(Tj|')/.test(rest)) return true;
  return /^\s*\]\s*TJ/.test(rest) || betweenArrayAndTJ(src, index);
}

function betweenArrayAndTJ(src, index) {
  const before = src.slice(Math.max(0, index - 80), index);
  const open = before.lastIndexOf("[");
  if (open < 0 || before.indexOf("]", open) >= 0) return false;
  const after = src.slice(index, index + 80);
  const close = after.indexOf("]");
  return close >= 0 && /^\s*TJ/.test(after.slice(close + 1));
}

function readPdfLiteral(src, start) {
  let body = "";
  for (let i = start + 1; i < src.length; i++) {
    if (src[i] === "\\") {
      body += src[i] + (src[i + 1] || "");
      i += 1;
      continue;
    }
    if (src[i] === ")") return { value: decodePdfLiteral(body), end: i + 1 };
    body += src[i];
  }
  return null;
}

function readPdfHex(src, start) {
  const end = src.indexOf(">", start + 1);
  if (end < 0) return null;
  const hex = src.slice(start + 1, end).replace(/\s/g, "");
  if (!hex || /[^0-9A-Fa-f]/.test(hex)) return null;
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2).padEnd(2, "0"), 16));
  }
  return { value: decodePdfBytes(bytes), end: end + 1 };
}

function decodePdfLiteral(body) {
  const bytes = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "\\") {
      bytes.push(body.charCodeAt(i) & 255);
      continue;
    }
    const next = body[++i];
    if (next === "n") bytes.push(10);
    else if (next === "r") bytes.push(13);
    else if (next === "t") bytes.push(9);
    else if (next === "b") bytes.push(8);
    else if (next === "f") bytes.push(12);
    else if (next >= "0" && next <= "7") {
      let oct = next;
      for (let k = 0; k < 2 && body[i + 1] >= "0" && body[i + 1] <= "7"; k++) oct += body[++i];
      bytes.push(parseInt(oct, 8));
    } else if (next) bytes.push(next.charCodeAt(0) & 255);
  }
  return decodePdfBytes(bytes);
}

function decodePdfBytes(bytes) {
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(new Uint8Array(bytes.slice(2))).trim();
  }
  return new TextDecoder("windows-1252").decode(new Uint8Array(bytes)).trim();
}
