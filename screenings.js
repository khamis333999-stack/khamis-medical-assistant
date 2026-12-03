const SCREENINGS = [
  { id: "hepb-birth", title: "Hepatitis B bei Geburt", ar: "التهاب الكبد B عند الولادة", minAge: 0, maxAge: 0.08, sex: "any", everyMonths: 0, aok: true, note: "جرعة الولادة في جدول التطعيم الشائع. لقاحات الجدول النظامي غالباً مدفوعة." },
  { id: "series-2m", title: "Impfung mit 2 Monaten", ar: "تطعيم عمر شهرين", minAge: 0.12, maxAge: 0.25, sex: "any", everyMonths: 0, aok: true, note: "غالباً: السداسي، المكورات الرئوية، الفيروس العجلي، والمكورات السحائية B." },
  { id: "series-4m", title: "Impfung mit 4 Monaten", ar: "تطعيم عمر 4 أشهر", minAge: 0.28, maxAge: 0.42, sex: "any", everyMonths: 0, aok: true, note: "جرعة المتابعة الشائعة في الجدول." },
  { id: "series-6m", title: "Impfung mit 6 Monaten", ar: "تطعيم عمر 6 أشهر", minAge: 0.45, maxAge: 0.62, sex: "any", everyMonths: 0, aok: true, note: "غالباً إكمال السداسي والمكورات حسب الجدول." },
  { id: "series-12m", title: "Impfung mit 11–14 Monaten", ar: "تطعيم عمر 11 إلى 14 شهراً", minAge: 0.9, maxAge: 1.25, sex: "any", everyMonths: 0, aok: true, note: "غالباً الحصبة والنكاف والحصبة الألمانية، مع جرعات إكمال أخرى." },
  { id: "u-school", title: "U-Untersuchungen und Schule", ar: "فحوصات الطفولة والسمع والبصر", minAge: 5, maxAge: 14, sex: "any", everyMonths: 24, aok: true, note: "فحوصات النمو والسمع والبصر في سن المدرسة ضمن المسار الشائع." },
  { id: "dental-child", title: "Zahnvorsorge ab 5", ar: "فحص الأسنان من عمر 5", minAge: 5, maxAge: 17, sex: "any", everyMonths: 6, aok: true, note: "متابعة الأسنان مرتين سنوياً تقريباً." },
  { id: "booster-school", title: "Auffrischung Schulalter", ar: "جرعات داعمة في سن المدرسة", minAge: 5, maxAge: 17, sex: "any", everyMonths: 0, aok: true, note: "جرعات الكزاز والدفتيريا والسعال الديكي وفحص الحصبة حسب العمر." },
  { id: "hpv", title: "HPV", ar: "لقاح فيروس الورم الحليمي", minAge: 9, maxAge: 17, sex: "any", everyMonths: 0, aok: true, note: "موصى به للفتيات والفتيان في الجدول الشائع، وغالباً مدفوع." },
  { id: "j-check", title: "J1 Jugenduntersuchung", ar: "فحص المراهقة", minAge: 12, maxAge: 17, sex: "any", everyMonths: 0, aok: true, note: "فحص الشباب الشائع حول عمر 12–14، وقد تليه متابعة." },
  { id: "checkup18", title: "Check-up 18–34", ar: "فحص مرة بين 18 و34", minAge: 18, maxAge: 34, sex: "any", everyMonths: 0, aok: true, note: "فحص لمرة واحدة في هذه الفئة ضمن التأمين الصحي الشائع." },
  { id: "dental", title: "Zahnvorsorge", ar: "فحص الأسنان للبالغين", minAge: 18, maxAge: 90, sex: "any", everyMonths: 6, aok: true, note: "مرتين في السنة تقريباً." },
  { id: "tetanus", title: "Tetanus-Auffrischung", ar: "جرعة الكزاز الداعمة", minAge: 18, maxAge: 90, sex: "any", everyMonths: 120, aok: true, note: "كل 10 سنوات تقريباً." },
  { id: "cervical", title: "Gebärmutterhalsvorsorge", ar: "فحص عنق الرحم", minAge: 20, maxAge: 90, sex: "f", everyMonths: 12, aok: true, note: "للنساء. المتابعة السنوية ثم وتيرة مختلفة من عمر 35 حسب البرنامج الشائع." },
  {
    id: "checkup35",
    title: "Gesundheits-Check-up ab 35",
    ar: "الفحص الدوري من عمر 35",
    minAge: 35,
    maxAge: 90,
    sex: "any",
    everyMonths: 36,
    aok: true,
    note: "كل 3 سنوات تقريباً. يشمل غالباً سكر الدم ودهون الدم والبول.",
  },
  {
    id: "skin",
    title: "Hautkrebsscreening",
    ar: "فحص سرطان الجلد",
    minAge: 35,
    maxAge: 90,
    sex: "any",
    everyMonths: 24,
    aok: true,
    note: "كل سنتين من عمر 35.",
  },
  {
    id: "colon-fit",
    title: "Darmkrebsvorsorge (Stuhltest)",
    ar: "الوقاية من سرطان الأمعاء، فحص البراز",
    minAge: 50,
    maxAge: 90,
    sex: "any",
    everyMonths: 12,
    aok: true,
    note: "اختبار البراز سنوياً من عمر 50 في البرنامج الشائع.",
  },
  {
    id: "colon-scope",
    title: "Darmkrebsvorsorge (Koloskopie)",
    ar: "منظار القولون",
    minAge: 50,
    maxAge: 90,
    sex: "any",
    everyMonths: 120,
    aok: true,
    note: "للرجال غالباً من 50 وللنساء من 55، كل 10 سنوات إذا كانت النتيجة طبيعية. الطبيب يحدد المناسبة.",
  },
  {
    id: "mammo",
    title: "Mammographie",
    ar: "تصوير الثدي",
    minAge: 50,
    maxAge: 75,
    sex: "f",
    everyMonths: 24,
    aok: true,
    note: "للنساء بين 50 و75، كل سنتين في برنامج الدعوة الشائع.",
  },
  {
    id: "flu",
    title: "Impfung: Influenza",
    ar: "لقاح الإنفلونزا",
    minAge: 60,
    maxAge: 90,
    sex: "any",
    everyMonths: 12,
    aok: true,
    note: "سنوياً من عمر 60 في توصيات التطعيم الشائعة. قد يُنصح به أبكر لحالات أخرى.",
  },
  { id: "prostate-exam", title: "Prostata-Tastuntersuchung", ar: "فحص البروستات باللمس", minAge: 45, maxAge: 90, sex: "m", everyMonths: 12, aok: true, note: "للرجال من 45 ضمن الوقاية الشائعة. تحليل PSA بلا سبب طبي غالباً على الحساب." },
  { id: "psa", title: "PSA-Test", ar: "تحليل PSA", minAge: 45, maxAge: 90, sex: "m", everyMonths: 12, aok: false, note: "إضافة خاصة شائعة (IGeL) وليست ضمن الوقاية الأساسية." },
  { id: "shingles", title: "Gürtelrose", ar: "لقاح الهربس النطاقي", minAge: 60, maxAge: 90, sex: "any", everyMonths: 0, aok: true, note: "من عمر 60 في التوصيات الشائعة، وغالباً مدفوع." },
  { id: "pneumo", title: "Pneumokokken ab 60", ar: "لقاح المكورات الرئوية من 60", minAge: 60, maxAge: 90, sex: "any", everyMonths: 0, aok: true, note: "للأكبر سناً ضمن الجدول الشائع." },
  { id: "travel-vax", title: "Reiseimpfungen", ar: "لقاحات السفر", minAge: 0, maxAge: 90, sex: "any", everyMonths: 0, aok: false, note: "غالباً على الحساب الخاص وليست من جدول التطعيم الأساسي." },
];

const SELF_PAY_EXTRAS = [
  { ar: "حزم تحاليل تخصصية خارج الفحص الدوري", note: "غالباً غير مدفوعة" },
  { ar: "فيتامينات إضافية بلا سبب طبي", note: "غالباً Selbstzahler" },
  { ar: "فحوصات خاصة إضافية مثل موجات أو باقات IGeL", note: "على الحساب" },
  { ar: "مكملات غذائية غير موصوفة", note: "غير مدفوعة" },
];

const LAB_TESTS = [
  {
    id: "cbc",
    ar: "تعداد الدم",
    de: "Blutbild",
    unit: "",
    minAge: 35,
    everyMonths: 36,
    aok: false,
    labels: ["Blutbild", "Загальний аналіз крові", "Tam kan", "تعداد الدم"],
  },
  {
    id: "glucose",
    ar: "سكر الدم",
    de: "Glukose",
    unit: "mg/dl",
    low: 70,
    high: 99,
    minAge: 35,
    everyMonths: 36,
    aok: true,
    labels: ["Glukose", "Blutzucker", "Glucose", "Глюкоза", "Цукор", "Glukoz", "Kan şekeri", "Kan sekeri", "سكر الدم", "الغلوكوز"],
  },
  {
    id: "cholesterol",
    ar: "الكوليسترول",
    de: "Cholesterin",
    unit: "mg/dl",
    high: 200,
    minAge: 35,
    everyMonths: 36,
    aok: true,
    labels: ["Gesamtcholesterin", "Cholesterin", "Cholesterol", "Холестерин", "Kolesterol", "كوليسترول"],
  },
  {
    id: "ldl",
    ar: "الكوليسترول الضار",
    de: "LDL",
    unit: "mg/dl",
    high: 130,
    minAge: 35,
    everyMonths: 36,
    aok: true,
    labels: ["LDL-Cholesterin", "LDL"],
  },
  {
    id: "hdl",
    ar: "الكوليسترول النافع",
    de: "HDL",
    unit: "mg/dl",
    low: 40,
    minAge: 35,
    everyMonths: 36,
    aok: true,
    labels: ["HDL-Cholesterin", "HDL"],
  },
  {
    id: "triglycerides",
    ar: "الدهون الثلاثية",
    de: "Triglyceride",
    unit: "mg/dl",
    high: 150,
    minAge: 35,
    everyMonths: 36,
    aok: true,
    labels: ["Triglyceride", "Triglycerides", "Тригліцериди", "Trigliserid", "الدهون الثلاثية"],
  },
  {
    id: "hemoglobin",
    ar: "الهيموغلوبين",
    de: "Hämoglobin",
    unit: "g/dl",
    low: 12,
    high: 17.5,
    minAge: 18,
    everyMonths: 36,
    aok: false,
    labels: ["Hämoglobin", "Hb", "Гемоглобін", "Hemoglobin", "هيموغلوبين"],
  },
  {
    id: "tsh",
    ar: "الغدة الدرقية",
    de: "TSH",
    unit: "mU/l",
    low: 0.4,
    high: 4,
    minAge: 35,
    everyMonths: 36,
    aok: false,
    labels: ["TSH", "Тиреотропін", "Tiroid"],
  },
  {
    id: "vitd",
    ar: "فيتامين د",
    de: "Vitamin D",
    unit: "ng/ml",
    low: 20,
    high: 80,
    minAge: 35,
    everyMonths: 12,
    aok: false,
    labels: ["Vitamin D", "25-OH", "Вітамін D", "D vitamini", "فيتامين د"],
  },
  {
    id: "liver",
    ar: "وظائف الكبد",
    de: "ALT / GPT",
    unit: "U/l",
    high: 40,
    minAge: 35,
    everyMonths: 36,
    aok: false,
    labels: ["ALT", "GPT", "АЛТ", "Karaciğer", "ALT"],
  },
  {
    id: "kidney",
    ar: "وظائف الكلى",
    de: "Kreatinin",
    unit: "mg/dl",
    low: 0.5,
    high: 1.3,
    minAge: 35,
    everyMonths: 36,
    aok: false,
    labels: ["Kreatinin", "Creatinine", "Креатинін", "Kreatinin", "الكرياتينين"],
  },
];

const AGE_LAB_IDS = ["cbc", "glucose", "cholesterol", "tsh", "vitd", "liver", "kidney"];

function labTest(id) {
  return LAB_TESTS.find((item) => item.id === id);
}

function appliesTo(item, age, sex) {
  if (age === "" || age == null) return false;
  const years = Number(age);
  if (!Number.isFinite(years) || years < 0) return false;
  if (years < item.minAge) return false;
  if (item.maxAge != null && years > item.maxAge) return false;
  if (item.sex && item.sex !== "any" && sex && sex !== "any" && item.sex !== sex) return false;
  if (item.id === "colon-scope" && sex === "f" && years < 55) return false;
  if (item.id === "travel-vax") return false;
  return true;
}

function addMonths(isoDate, months) {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  date.setMonth(date.getMonth() + months);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function extractLabs(text) {
  const found = [];
  if (!text) return found;
  for (const test of LAB_TESTS) {
    for (const label of test.labels) {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = text.match(new RegExp("(?:^|\\n|\\s)" + escaped + "\\s*[:\\-]?\\s*(-?\\d+(?:[.,]\\d+)?)", "i"));
      if (!match) continue;
      found.push({
        testId: test.id,
        value: Number(match[1].replace(",", ".")),
        unit: test.unit,
      });
      break;
    }
  }
  return found;
}

function trendLabel(previous, current) {
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return "";
  const tolerance = Math.max(Math.abs(previous) * 0.03, 0.05);
  if (Math.abs(current - previous) <= tolerance) return "ثابت";
  return current > previous ? "ارتفاع" : "انخفاض";
}
