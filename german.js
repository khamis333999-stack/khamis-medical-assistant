const TEXT_LIMIT = 20000;
const PDF_LIMIT = 8000000;

const MEDICAL_LANGS = {
  ar: {
    label: "العربية",
    cues: /مريض|تحليل|تشخيص|طبيب|مختبر|وصفة|دواء|مستشفى/g,
    patient: "المريض|اسم المريض|الاسم",
    birth: "تاريخ الميلاد|تاريخ الولادة",
    date: "تاريخ التقرير|تاريخ الفحص|تاريخ الملف|التاريخ",
    doctor: "الطبيب|الطبيبة|الدكتور|الدكتورة",
    facility: "المختبر|المستشفى|العيادة|المركز",
    diagnosis: "التشخيص|النتيجة|الخلاصة",
    meds: "الأدوية|الدواء|العلاج|الوصفة",
    medStop: "^(التشخيص|النتيجة|المريض|الطبيب)",
    sex: "الجنس",
    male: "ذكر",
    female: "أنثى",
    prescription: "وصفة|دواء|علاج",
    imaging: "أشعة|تصوير|رنين|مقطعي",
    report: "تقرير|إفادة",
    lab: "تحليل|مختبر|دم",
  },
  de: {
    label: "الألمانية",
    cues: /[äöüÄÖÜß]|befund|patient|labor|arzt|verordnung|geburt|blut/gi,
    patient: "Patient(?:enname)?",
    birth: "Geburtsdatum|Geb\\.",
    date: "Untersuchungsdatum|Befunddatum|Entlassungsdatum|Datum",
    doctor: "Arzt|Ärztin|Aerztin|Behandler",
    facility: "Labor|Praxis|Klinik|Krankenhaus|Institut",
    diagnosis: "Diagnose|Beurteilung|Befund",
    meds: "Medikation|Verordnung|Rezept",
    medStop: "^(diagnose|befund|beurteilung|patient|arzt)\\b",
    sex: "Geschlecht",
    male: "männlich|\\bm\\b|male",
    female: "weiblich|\\bw\\b|female",
    prescription: "rezept|verordnung|medikation",
    imaging: "röntgen|roentgen|sonographie|ultraschall|computertom|magnetresonanz|\\bMRT\\b|\\bCT\\b",
    report: "arztbrief|entlassungsbrief|anamnes",
    lab: "labor|blutbild|hämatolog|hamatolog|befund",
  },
  uk: {
    label: "الأوكرانية",
    cues: /Пацієнт|пацієнт|Лікар|лікар|Аналіз|аналіз|Діагноз|діагноз|Лаборатор|лаборатор|Висновок|висновок/g,
    patient: "Пацієнт|пацієнт|ПІБ|Ім.?я|ім.?я",
    birth: "Дата народження|дата народження",
    date: "Дата обстеження|дата обстеження|Дата документа|дата документа|Дата|дата",
    doctor: "Лікар|лікар",
    facility: "Лабораторія|лабораторія|Клініка|клініка|Лікарня|лікарня|Поліклініка|поліклініка",
    diagnosis: "Діагноз|діагноз|Висновок|висновок",
    meds: "Призначення|призначення|Медикаменти|медикаменти|Ліки|ліки",
    medStop: "^(діагноз|висновок|пацієнт|лікар)\\b",
    sex: "Стать|стать",
    male: "чоловіча|чол\\.|\\bч\\b",
    female: "жіноча|жін\\.|\\bж\\b",
    prescription: "рецепт|Рецепт|призначення|Призначення|ліки|Ліки",
    imaging: "УЗД|узд|ультразвук|Ультразвук|МРТ|КТ|рентген|Рентген",
    report: "виписка|Виписка|висновок|Висновок|епікриз|Епікриз",
    lab: "аналіз|Аналіз|кров|Кров|лаборатор|Лаборатор|гемоглобін|Гемоглобін",
  },
  tr: {
    label: "التركية",
    cues: /hasta|doktor|tahlil|tanı|tani|laboratuvar|reçete|recete|kan/gi,
    patient: "Hasta(?:\\s*ad[ıi])?|Ad[ıi]\\s*Soyad[ıi]",
    birth: "Doğum tarihi|Dogum tarihi",
    date: "Tetkik tarihi|Belge tarihi|Rapor tarihi|Tarih",
    doctor: "Doktor|Hekim",
    facility: "Laboratuvar|Klinik|Hastane|Poliklinik",
    diagnosis: "Tanı|Tani|Sonuç|Sonuc|Bulgu",
    meds: "İlaçlar|Ilaclar|İlaç|Ilac|Reçete|Recete|Tedavi",
    medStop: "^(tanı|tani|sonuç|sonuc|hasta|doktor)\\b",
    sex: "Cinsiyet",
    male: "erkek|\\bE\\b",
    female: "kadın|kadin|\\bK\\b",
    prescription: "reçete|recete|ilaç|ilac|tedavi",
    imaging: "ultrason|röntgen|rontgen|\\bMR\\b|\\bBT\\b|tomografi",
    report: "epikriz|rapor|taburcu",
    lab: "tahlil|laboratuvar|kan|hemoglob",
  },
  en: {
    label: "الإنجليزية",
    cues: /patient|doctor|diagnosis|clinic|laboratory|medication|birth/gi,
    patient: "Patient(?: name)?|Full name",
    birth: "Date of birth|DOB|Birth date",
    date: "Report date|Document date|Examination date|Date",
    doctor: "Doctor|Physician|Clinician",
    facility: "Clinic|Hospital|Laboratory|Lab",
    diagnosis: "Diagnosis|Assessment|Impression",
    meds: "Medications|Medication|Prescription|Drugs",
    medStop: "^(diagnosis|assessment|patient|doctor)\\b",
    sex: "Sex|Gender",
    male: "male|\\bm\\b",
    female: "female|\\bf\\b",
    prescription: "prescription|medication",
    imaging: "x-ray|ultrasound|mri|\\bct\\b|imaging",
    report: "discharge|report|summary",
    lab: "laboratory|lab result|blood test|hemoglobin",
  },
};

async function readMedicalFile(file, language) {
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
  const parsed = parseMedical(text, language || "ar");
  return {
    text,
    language: parsed.language,
    german: parsed.language === "de" && parsed.matched,
    parsed,
  };
}

function cleanText(value) {
  return String(value || "")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseGermanMedical(text) {
  return parseMedical(text, "de");
}

function ageYearsFromIso(iso) {
  if (!iso) return null;
  const birth = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + now.getMonth() - birth.getMonth();
  if (now.getDate() < birth.getDate()) months -= 1;
  return months < 0 ? null : months / 12;
}

function parseMedical(text, language) {
  const code = MEDICAL_LANGS[language] ? language : "ar";
  const lang = MEDICAL_LANGS[code];
  const empty = {
    language: code,
    matched: false,
    german: false,
    kind: "",
    patient: "",
    birthDate: "",
    docDate: "",
    doctor: "",
    facility: "",
    diagnosis: "",
    medications: "",
    sex: "",
    age: "",
  };
  if (!text) return empty;
  const cues = text.match(lang.cues);
  const matched = (cues || []).length >= 2;
  const birthDate = normalizeGermanDate(field(text, lang.birth));
  const sex = detectSex(text, lang);
  return {
    language: code,
    matched,
    german: empty.language === "de" && matched,
    kind: documentKind(text, lang),
    patient: field(text, lang.patient),
    birthDate,
    docDate: normalizeGermanDate(field(text, lang.date)),
    doctor: field(text, lang.doctor),
    facility: field(text, lang.facility),
    diagnosis: field(text, lang.diagnosis),
    medications: medicationsFrom(text, lang),
    sex,
    age: ageFromIso(birthDate),
  };
}

function detectSex(text, lang) {
  const raw = field(text, lang.sex);
  if (!raw) return "";
  if (new RegExp(lang.female, "i").test(raw)) return "f";
  if (new RegExp(lang.male, "i").test(raw)) return "m";
  return "";
}

function ageFromIso(iso) {
  const years = ageYearsFromIso(iso);
  if (years == null) return "";
  if (years < 2) return `${Math.max(0, Math.round(years * 12))} شهراً`;
  return String(Math.floor(years));
}

function field(text, labels) {
  const match = text.match(
    new RegExp("(?:^|\\n)\\s*(?:" + labels + ")\\s*[:\\-]\\s*([^\\n]{1,160})", "i")
  );
  return match ? match[1].trim() : "";
}

function documentKind(text, lang) {
  if (new RegExp(lang.prescription, "i").test(text)) return "وصفة";
  if (new RegExp(lang.imaging, "i").test(text)) return "أشعة";
  if (new RegExp(lang.report, "i").test(text)) return "تقرير";
  if (new RegExp(lang.lab, "i").test(text)) return "تحليل";
  return "";
}

function medicationsFrom(text, lang) {
  const match = text.match(
    new RegExp("(?:^|\\n)\\s*(?:" + lang.meds + ")\\s*[:\\-]?\\s*([\\s\\S]{0,500})", "i")
  );
  if (!match) return "";
  const stop = new RegExp(lang.medStop, "i");
  const lines = [];
  for (const line of match[1].split("\n").map((item) => item.trim()).filter(Boolean)) {
    if (stop.test(line)) break;
    lines.push(line);
    if (lines.length === 6) break;
  }
  return lines.join(" · ");
}

function normalizeGermanDate(value) {
  const match = String(value || "").match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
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
