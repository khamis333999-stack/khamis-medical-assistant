const REF_COPY = {
  ar: {
    tab: "مرجع تعليمي",
    title: "أمثلة طبيعية للتعليم",
    intro: "هذه رسوم توضيحية وقيم عامة للبالغين. ليست صور مريض وليست نتيجة مختبرك. مدى ورقة التحليل هو المرجع.",
    chest: "مخطط تعليمي لصدر طبيعي",
    bone: "مخطط تعليمي لعظم طبيعي",
    labs: "نوافذ رقمية شائعة للتحاليل",
    low: "أدنى",
    high: "أعلى",
    unit: "الوحدة",
  },
  de: {
    tab: "Referenz",
    title: "Normale Beispiele zur Einordnung",
    intro: "Das sind Schemazeichnungen und häufig gedruckte Erwachsenenwerte. Kein Patientenbild und kein Laborbefund. Der Bereich auf dem Laborblatt gilt.",
    chest: "Lernschema eines unauffälligen Brustkorbs",
    bone: "Lernschema eines unauffälligen Röhrenknochens",
    labs: "Häufig gedruckte Zahlenfenster",
    low: "unten",
    high: "oben",
    unit: "Einheit",
  },
  en: {
    tab: "Reference",
    title: "Normal examples for learning",
    intro: "These are schematic drawings and commonly printed adult windows. They are not a patient image and not your lab report. The range on the lab sheet is the reference.",
    chest: "Educational outline of a normal chest",
    bone: "Educational outline of a normal long bone",
    labs: "Commonly printed numeric windows",
    low: "lower",
    high: "upper",
    unit: "Unit",
  },
  uk: {
    tab: "Довідник",
    title: "Нормальні приклади для навчання",
    intro: "Це схеми та часто друковані вікна для дорослих. Це не знімок пацієнта і не ваш аналіз. Межі на бланку лабораторії є орієнтиром.",
    chest: "Навчальна схема звичайної грудної клітки",
    bone: "Навчальна схема звичайної трубчастої кістки",
    labs: "Часто друковані числові вікна",
    low: "нижче",
    high: "вище",
    unit: "Одиниця",
  },
  tr: {
    tab: "Referans",
    title: "Öğrenmek için normal örnekler",
    intro: "Bunlar şema çizimler ve sık basılan erişkin aralıklarıdır. Hasta görüntüsü veya sizin laboratuvar raporunuz değildir. Rapordaki aralık geçerlidir.",
    chest: "Normal göğüs için eğitim şeması",
    bone: "Normal uzun kemik için eğitim şeması",
    labs: "Sık basılan sayı aralıkları",
    low: "alt",
    high: "üst",
    unit: "Birim",
  },
};

const REF_RANGES = [
  { name: { ar: "كريات بيضاء", de: "Leukozyten", en: "White cells", uk: "Лейкоцити", tr: "Lökosit" }, low: "4", high: "11", unit: "10⁹/L" },
  { name: { ar: "هيموغلوبين", de: "Hämoglobin", en: "Hemoglobin", uk: "Гемоглобін", tr: "Hemoglobin" }, low: "12", high: "17.5", unit: "g/dl" },
  { name: { ar: "صفائح", de: "Thrombozyten", en: "Platelets", uk: "Тромбоцити", tr: "Trombosit" }, low: "150", high: "400", unit: "10⁹/L" },
  { name: { ar: "سكر صيامي شائع", de: "Nüchtern-Glukose", en: "Fasting glucose", uk: "Глюкоза натще", tr: "Açlık glukozu" }, low: "70", high: "99", unit: "mg/dl" },
  { name: { ar: "HbA1c مثال شائع", de: "HbA1c, oft gedruckt", en: "HbA1c, often printed", uk: "HbA1c, часто друкують", tr: "HbA1c, sık basılan" }, low: "", high: "5.7", unit: "%" },
  { name: { ar: "كوليسترول كلي", de: "Gesamtcholesterin", en: "Total cholesterol", uk: "Загальний холестерин", tr: "Toplam kolesterol" }, low: "", high: "200", unit: "mg/dl" },
  { name: { ar: "LDL", de: "LDL", en: "LDL", uk: "LDL", tr: "LDL" }, low: "", high: "130", unit: "mg/dl" },
  { name: { ar: "HDL", de: "HDL", en: "HDL", uk: "HDL", tr: "HDL" }, low: "40", high: "", unit: "mg/dl" },
  { name: { ar: "الدهون الثلاثية", de: "Triglyceride", en: "Triglycerides", uk: "Тригліцериди", tr: "Trigliserid" }, low: "", high: "150", unit: "mg/dl" },
  { name: { ar: "ALT", de: "ALT", en: "ALT", uk: "АЛТ", tr: "ALT" }, low: "", high: "40", unit: "U/l" },
  { name: { ar: "AST", de: "AST", en: "AST", uk: "АСТ", tr: "AST" }, low: "", high: "40", unit: "U/l" },
  { name: { ar: "الكرياتينين", de: "Kreatinin", en: "Creatinine", uk: "Креатинін", tr: "Kreatinin" }, low: "0.5", high: "1.3", unit: "mg/dl" },
];

function refCopy(code) {
  return REF_COPY[code] || REF_COPY.ar;
}

const COMPARE_LABS = [
  { id: "wbc", ar: "كريات بيضاء", en: "White cells", aliases: ["wbc", "leukocytes", "leukozyten", "كريات بيضاء"], low: 4, high: 11, unit: "10^9/L" },
  { id: "hemoglobin", ar: "هيموغلوبين", en: "Hemoglobin", aliases: ["hb", "hämoglobin", "هيموغلوبين"], low: 12, high: 17.5, unit: "g/dl" },
  { id: "platelets", ar: "صفائح", en: "Platelets", aliases: ["plt", "thrombozyten", "صفائح"], low: 150, high: 400, unit: "10^9/L" },
  { id: "glucose", ar: "سكر الدم", en: "Glucose", aliases: ["glucose", "glukose", "fasting glucose", "سكر", "سكر الدم"], low: 70, high: 99, unit: "mg/dl" },
  { id: "hba1c", ar: "سكر تراكمي", en: "HbA1c", aliases: ["hba1c", "a1c", "سكر تراكمي"], low: null, high: 5.7, unit: "%" },
  { id: "cholesterol", ar: "الكوليسترول", en: "Cholesterol", aliases: ["cholesterol", "cholesterin", "كوليسترول"], low: null, high: 200, unit: "mg/dl" },
  { id: "ldl", ar: "الكوليسترول الضار", en: "LDL", aliases: ["ldl"], low: null, high: 130, unit: "mg/dl" },
  { id: "hdl", ar: "الكوليسترول النافع", en: "HDL", aliases: ["hdl"], low: 40, high: null, unit: "mg/dl" },
  { id: "triglycerides", ar: "الدهون الثلاثية", en: "Triglycerides", aliases: ["triglyceride", "triglycerides", "دهون"], low: null, high: 150, unit: "mg/dl" },
  { id: "alt", ar: "إنزيم الكبد", en: "ALT", aliases: ["alt", "gpt"], low: null, high: 40, unit: "U/l" },
  { id: "ast", ar: "إنزيم الكبد AST", en: "AST", aliases: ["ast", "got"], low: null, high: 40, unit: "U/l" },
  { id: "creatinine", ar: "الكرياتينين", en: "Creatinine", aliases: ["creatinine", "kreatinin", "كرياتينين"], low: 0.5, high: 1.3, unit: "mg/dl" },
  { id: "tsh", ar: "الغدة الدرقية", en: "TSH", aliases: ["tsh"], low: 0.4, high: 4, unit: "mU/l" },
  { id: "vitd", ar: "فيتامين د", en: "Vitamin D", aliases: ["vitamin d", "25-oh", "فيتامين د"], low: 20, high: 80, unit: "ng/ml" },
];

function compareLab(name, value) {
  const needle = String(name || "").trim().toLowerCase();
  const number = Number(String(value).replace(",", "."));
  if (!needle || !Number.isFinite(number)) return null;
  const test = COMPARE_LABS.find((item) => (
    item.id === needle
    || item.ar === name
    || item.en.toLowerCase() === needle
    || item.aliases.some((alias) => needle === alias || needle.includes(alias))
  ));
  if (!test) return null;
  let flag = "ok";
  if (test.low != null && number < test.low) flag = "low";
  if (test.high != null && number > test.high) flag = "high";
  return { id: test.id, ar: test.ar, en: test.en, low: test.low, high: test.high, unit: test.unit, value: number, flag };
}

function labTrend(values) {
  const numbers = values.map(Number).filter((item) => Number.isFinite(item));
  if (numbers.length < 2) return "one";
  const last = numbers[numbers.length - 1];
  const prev = numbers[numbers.length - 2];
  if (last > prev) return "up";
  if (last < prev) return "down";
  return "flat";
}
