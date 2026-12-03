const SPECIALTIES = [
  { id: "cardio", ar: "قلب", de: "Kardiologie", en: "Cardiology", uk: "Кардіологія", tr: "Kardiyoloji", keys: "herz herzinfarkt blood pressure blutdruck cholesterol cholesterin ضغط كوليسترول قلب" },
  { id: "neuro", ar: "أعصاب", de: "Neurologie", en: "Neurology", uk: "Неврологія", tr: "Nöroloji", keys: "neuro kopfschmerz migraine صداع عصب" },
  { id: "onco", ar: "أورام", de: "Onkologie", en: "Oncology", uk: "Онкологія", tr: "Onkoloji", keys: "tumor krebs cancer ورم سرطان" },
  { id: "pedia", ar: "أطفال", de: "Pädiatrie", en: "Pediatrics", uk: "Педіатрія", tr: "Pediatri", keys: "kind pediatric طفل" },
  { id: "gyn", ar: "نساء وتوليد", de: "Gynäkologie", en: "Gynecology", uk: "Гінекологія", tr: "Jinekoloji", keys: "gyn schwanger uterus حمل نسائية" },
  { id: "uro", ar: "مسالك بولية", de: "Urologie", en: "Urology", uk: "Урологія", tr: "Üroloji", keys: "urolog prostata niere بول بروستات" },
  { id: "ortho", ar: "عظام", de: "Orthopädie", en: "Orthopedics", uk: "Ортопедія", tr: "Ortopedi", keys: "ortho gelenk knie fracture كسر مفصل عظام" },
  { id: "derm", ar: "جلدية", de: "Dermatologie", en: "Dermatology", uk: "Дерматологія", tr: "Dermatoloji", keys: "haut skin rash ekzem جلد" },
  { id: "eye", ar: "عيون", de: "Augenheilkunde", en: "Ophthalmology", uk: "Офтальмологія", tr: "Göz hastalıkları", keys: "auge eye seh عيون بصر" },
  { id: "ent", ar: "أنف وأذن وحنجرة", de: "HNO", en: "ENT", uk: "Отоларингологія", tr: "KBB", keys: "hno hals ohr nase أذن حلق" },
  { id: "psych", ar: "طب نفسي", de: "Psychiatrie", en: "Psychiatry", uk: "Психіатрія", tr: "Psikiyatri", keys: "depress angst psych اكتئاب قلق" },
  { id: "radio", ar: "أشعة", de: "Radiologie", en: "Radiology", uk: "Радіологія", tr: "Radyoloji", keys: "radiolog mrt ct أشعة" },
  { id: "lab", ar: "طب مخبري", de: "Labormedizin", en: "Laboratory medicine", uk: "Лабораторна медицина", tr: "Laboratuvar tıbbı", keys: "labor laborbefund مختبر تحليل" },
  { id: "endo", ar: "غدد صماء", de: "Endokrinologie", en: "Endocrinology", uk: "Ендокринологія", tr: "Endokrinoloji", keys: "diabetes glukose zucker schilddrüse سكر غدة" },
  { id: "pulmo", ar: "صدرية", de: "Pneumologie", en: "Pulmonology", uk: "Пульмонологія", tr: "Göğüs hastalıkları", keys: "lunge asthma husten رئة ربو سعال" },
  { id: "gastro", ar: "جهاز هضمي", de: "Gastroenterologie", en: "Gastroenterology", uk: "Гастроентерологія", tr: "Gastroenteroloji", keys: "magen darm leber معدة كبد" },
  { id: "internal", ar: "باطنية", de: "Innere Medizin", en: "Internal medicine", uk: "Внутрішня медицина", tr: "İç hastalıkları", keys: "innere internist باطنية" },
];

const HERB_NOTES = [
  { id: "nausea", keys: "übelkeit nausea غثيان bulantı", plant: "الزنجبيل", use: "يُذكر أحياناً مع الغثيان الخفيف." },
  { id: "sleep", keys: "schlaf sleep insomnia أرق uyku", plant: "البابونج أو الناردين", use: "يُذكر أحياناً مع صعوبة النوم." },
  { id: "cough", keys: "husten cough سعال öksürük", plant: "الزعتر أو العسل للبالغين", use: "يُذكر أحياناً مع السعال الخفيف. العسل غير مناسب للرضع." },
];

const HARD_STOP = /insulin|warfarin|marcumar|antibiotic|antibiot|chemother|كيميائ|أنسولين|مضاد حيوي/i;
const URGENT = /notfall|akut|emergency|urgent|reanimation|schlaganfall|herzinfarkt|طوارئ|عاجل|جلطة|نوبة|acil|інсульт|інфаркт/i;
const MEDIUM = /schmerz|pain|blutung|bleeding|fieber|fever|ألم|نزيف|حرارة|ağrı|kanama/i;

function specialtyById(id) {
  return SPECIALTIES.find((item) => item.id === id);
}

function matchSpecialties(text) {
  const hay = String(text || "").toLowerCase();
  return SPECIALTIES.filter((item) => {
    const names = `${item.ar} ${item.de} ${item.en} ${item.uk} ${item.tr} ${item.keys}`.toLowerCase();
    return names.split(/\s+/).some((word) => word.length > 3 && hay.includes(word));
  });
}

function suggestSpecialties(file, labs, age, sex) {
  const parsed = file?.parsed || {};
  const blob = `${parsed.diagnosis || ""} ${parsed.medications || ""} ${parsed.doctor || ""} ${file?.text || ""}`;
  const found = new Map();
  for (const item of matchSpecialties(blob)) found.set(item.id, item);
  if (Number(age) > 0 && Number(age) < 18) found.set("pedia", specialtyById("pedia"));
  if (sex === "f" && /gyn|حمل|schwanger/i.test(blob)) found.set("gyn", specialtyById("gyn"));
  const glucose = (labs || []).some((item) => item.testId === "glucose");
  const lipid = (labs || []).some((item) => ["cholesterol", "ldl", "hdl", "triglycerides"].includes(item.testId));
  if (glucose) found.set("endo", specialtyById("endo"));
  if (lipid || /blutdruck|pressure|ضغط/i.test(blob)) found.set("cardio", specialtyById("cardio"));
  return [...found.values()].filter(Boolean);
}

function herbCards(medicationText) {
  const text = String(medicationText || "");
  if (!text.trim()) return [];
  if (HARD_STOP.test(text)) {
    return [{ plant: "لا يُقترح بديل نباتي", use: "هذا الدواء لا يُستبدل بنبات. القرار للطبيب فقط." }];
  }
  const hits = HERB_NOTES.filter((item) => item.keys.split(" ").some((word) => text.toLowerCase().includes(word)));
  return hits.length ? hits : [{ plant: "لا توجد مطابقة شائعة", use: "لم تُعرف ملاحظة نباتية عامة لهذا الاسم. لا توقف الدواء." }];
}

function riskFromText(text, mime) {
  const imageLike = !text && (String(mime || "").startsWith("image/") || mime === "application/pdf");
  if (!text) {
    return {
      level: imageLike ? "unknown" : "low",
      label: imageLike ? "غير معروف" : "منخفض",
      note: "لا يوجد نص مقروء. الصورة وحدها لا تُقيَّم هنا كتقدير طبي. إذا كنت قلقًا فراجع الطبيب.",
    };
  }
  if (URGENT.test(text)) {
    return { level: "high", label: "مرتفع", note: "ظهر لفظ استعجال في النص. هذا ليس تشخيصاً. إذا كانت الحالة طارئة فاتصل بالإسعاف أو الطوارئ." };
  }
  if (MEDIUM.test(text)) {
    return { level: "medium", label: "متوسط", note: "ظهر وصف قد يحتاج متابعة. هذا مؤشر لفظي فقط، والطبيب يقرر." };
  }
  return { level: "low", label: "منخفض", note: "لم تظهر ألفاظ استعجال في النص المستخرج. هذا لا يعني أن الحالة سليمة." };
}

function lineSet(value) {
  return new Set(String(value || "").split(/[·\n,;]+/).map((item) => item.trim()).filter(Boolean));
}

const CONDITION_GUIDES = [
  { keys: "diabetes zucker glukose سكر سكري diyabet", title: "السكري", care: "معلومات عامة: انتظام مواعيد الطعام، تقليل السكريات، المشي حسب طاقة الشخص، ومتابعة قياس السكر كما طلب الطبيب." },
  { keys: "hypertonie blutdruck pressure ضغط hipertansiyon", title: "ارتفاع الضغط", care: "معلومات عامة: تقليل الملح، هدوء النوم، والحركة المعتدلة. لا تُغيّر دواء الضغط دون الطبيب." },
  { keys: "asthma ربو asthma", title: "الربو", care: "معلومات عامة: تجنب المهيجات المعروفة والالتزام بخطة البخاخ التي كتبها الطبيب." },
];

const MED_FACTS = [
  { keys: "ibuprofen ibu", name: "إيبوبروفين", purpose: "مسكن ومضاد التهاب شائع", effect: "قد يزعج المعدة", caution: "يُسأل الطبيب أو الصيدلي قبل استعماله مع أدوية الضغط أو مشاكل الكلى." },
  { keys: "metformin", name: "ميتفورمين", purpose: "يُستخدم كثيراً في السكري", effect: "قد يسبب اضطراباً هضمياً", caution: "لا يُوقف إلا بقرار الطبيب." },
  { keys: "ramipril enalapril lisinopril", name: "دواء من مجموعة الضغط", purpose: "يُستخدم لضغط الدم", effect: "قد يسبب سعالاً أو دوخة", caution: "لا يُجمع مع بدائل ملحية أو يُوقف دون استشارة." },
];

function conditionGuide(diagnosis) {
  const text = String(diagnosis || "");
  const hits = CONDITION_GUIDES.filter((item) => item.keys.split(" ").some((word) => text.toLowerCase().includes(word)));
  if (!hits.length) return "لا توجد إرشادات عامة محفوظة لهذا التشخيص. هذه الصفحة لا تستنتج مرضاً جديداً. اسأل طبيبك.";
  return hits.map((item) => `${item.title}: ${item.care}`).join("\n");
}

function compareDiseases(diagnoses) {
  const names = [...new Set(String(diagnoses || "").split(/[·\n,;]+/).map((item) => item.trim()).filter(Boolean))];
  if (names.length < 2) return "يلزم تشخيصان على الأقل للمقارنة. أدخل تقريرين أو تشخيصين مختلفين.";
  return names.map((name) => `${name}\n${conditionGuide(name)}`).join("\n\n");
}

function medicationClassSuggestions(diagnosis, labRows) {
  const text = `${diagnosis || ""} ${(labRows || []).map((item) => item.testId).join(" ")}`.toLowerCase();
  const classes = [];
  if (/diabetes|zucker|glukose|glucose|سكر|سكري/.test(text) || (labRows || []).some((item) => item.testId === "glucose")) {
    classes.push("فئة أدوية السكري، إذا أكد الطبيب التشخيص.");
  }
  if (/blutdruck|pressure|hyperton|ضغط/.test(text)) classes.push("فئة أدوية ضغط الدم، إذا أكد الطبيب التشخيص.");
  if (/cholesterol|cholesterin|lipid|كوليسترول|دهون/.test(text) || (labRows || []).some((item) => ["cholesterol", "ldl", "triglycerides"].includes(item.testId))) {
    classes.push("فئة أدوية دهون الدم، إذا رأى الطبيب أن القيم تحتاج علاجاً.");
  }
  const body = classes.length
    ? classes.join("\n")
    : "لا توجد فئة دوائية عامة مطابقة للنص أو للقيم المحفوظة.";
  return `${body}\nهذا اقتراح لفئة دوائية فقط، وليس وصفة ولا اسماً لدواء ولا جرعة. لا تبدأ علاجاً ولا تغيّره إلا مع الطبيب.`;
}

function compareMedications(medications) {
  const names = [...new Set(String(medications || "").split(/[·\n,;]+/).map((item) => item.trim()).filter(Boolean))];
  if (!names.length) return "لا توجد أدوية مستخرجة للمقارنة.";
  const lines = names.map((name) => {
    const fact = MED_FACTS.find((item) => item.keys.split(" ").some((word) => name.toLowerCase().includes(word)));
    if (!fact) return `${name}: لا توجد بطاقة موثوقة هنا. اسأل الطبيب أو الصيدلي عن الغرض والآثار والتعارض.`;
    return `${name}: ${fact.purpose}. أثر شائع: ${fact.effect}. ${fact.caution}`;
  });
  return `${lines.join("\n")}\nهذه مقارنة معلوماتية وليست قراراً دوائياً. الطبيب والصيدلي هما المرجع.`;
}

function compareReports(a, b) {
  const fields = [
    ["التشخيص", a?.parsed?.diagnosis, b?.parsed?.diagnosis],
    ["الأدوية", a?.parsed?.medications, b?.parsed?.medications],
    ["الطبيب", a?.parsed?.doctor, b?.parsed?.doctor],
  ];
  return fields.map(([label, left, right]) => {
    const oldSet = lineSet(left);
    const newSet = lineSet(right);
    const added = [...newSet].filter((item) => !oldSet.has(item));
    const removed = [...oldSet].filter((item) => !newSet.has(item));
    return { label, added, removed };
  });
}
