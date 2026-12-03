const DB_NAME = "medical-assistant";
const DB_VERSION = 4;
const PAGE_SIZE = 40;
const LANG_PILL = { ar: "ملف عربي", de: "ملف ألماني", uk: "ملف أوكراني", tr: "ملف تركي", en: "ملف إنجليزي" };
const LANG_NAME = { ar: "عربي", de: "ألماني", uk: "أوكراني", tr: "تركي", en: "إنجليزي" };

const $ = (id) => document.getElementById(id);

let dbPromise;
let files = [];
let appointments = [];
let reminders = [];
let meds = [];
let contacts = [];
let screeningState = [];
let labs = [];
let labTasks = [];
let profile = { birthDate: "", sex: "any" };
let aiSettings = { apiUrl: "", apiKey: "", model: "gpt-4o-mini" };
let viewerUrl = "";
let pendingRead = null;
let sessionKey = null;
let idleTimer = 0;
let herbNotes = "";
let bonusEntries = [];
let hausarzt = { name: "", place: "" };
let mapsKey = "";
let dentist = { name: "", phone: "", address: "" };
let specialistList = [];
let editingSpecialistId = "";
let aokPhone = "";
let scans = [];
let patientQuery = "";
let patientPage = 0;
let fileQuery = "";
let fileCategory = "";
let filePage = 0;
let archivePage = 0;
let fileTotal = 0;
let patientTotal = 0;
let snippetMeds = "";
let snippetDoctors = "";
let listGeneration = 0;
let backfillRunning = false;
const fileCache = new Map();

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        const tx = request.transaction;
        const ensure = (name) => (
          db.objectStoreNames.contains(name)
            ? tx.objectStore(name)
            : db.createObjectStore(name, { keyPath: "id" })
        );
        const index = (store, name, key) => {
          if (!store.indexNames.contains(name)) store.createIndex(name, key);
        };
        const filesStore = ensure("files");
        index(filesStore, "addedAt", "addedAt");
        index(filesStore, "category", "category");
        ensure("appointments");
        for (const name of ["reminders", "screenings", "labs", "labTasks", "settings", "scans"]) ensure(name);
        const patients = ensure("patients");
        index(patients, "nameLower", "nameLower");
        index(patients, "updatedAt", "updatedAt");
        const fileIndex = ensure("fileIndex");
        index(fileIndex, "addedAt", "addedAt");
        index(fileIndex, "nameLower", "nameLower");
        index(fileIndex, "patientLower", "patientLower");
        index(fileIndex, "category", "category");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function getAll(storeName) {
  const db = await openDb();
  const rows = await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (storeName !== "files") return rows;
  const opened = [];
  for (const row of rows) opened.push(await unsealFile(row));
  return opened;
}

async function put(storeName, value) {
  const db = await openDb();
  const stored = storeName === "files" ? await sealFile(structuredClone(value)) : value;
  const tx = db.transaction(storeName, "readwrite");
  tx.objectStore(storeName).put(stored);
  await txDone(tx);
}

async function remove(storeName, id) {
  const db = await openDb();
  const tx = db.transaction(storeName, "readwrite");
  tx.objectStore(storeName).delete(id);
  await txDone(tx);
}

async function putMany(storeName, values) {
  if (!values.length) return;
  const db = await openDb();
  const tx = db.transaction(storeName, "readwrite");
  const store = tx.objectStore(storeName);
  for (const value of values) store.put(value);
  await txDone(tx);
}

async function getOne(storeName, id) {
  const db = await openDb();
  const row = await new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  if (!row || storeName !== "files") return row;
  return unsealFile(row);
}

async function countStore(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function sliceStore(storeName, { index, range, direction, offset, limit, test }) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const source = index ? tx.objectStore(storeName).index(index) : tx.objectStore(storeName);
    const request = source.openCursor(range || null, direction || "next");
    const rows = [];
    let toSkip = test ? offset : 0;
    let didAdvance = false;
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve({ rows, hasMore: false });
        return;
      }
      if (!test && offset > 0 && !didAdvance) {
        didAdvance = true;
        cursor.advance(offset);
        return;
      }
      if (test && !test(cursor.value)) {
        cursor.continue();
        return;
      }
      if (toSkip > 0) {
        toSkip -= 1;
        cursor.continue();
        return;
      }
      if (rows.length === limit) {
        resolve({ rows, hasMore: true });
        return;
      }
      rows.push(cursor.value);
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

function clipText(value, max) {
  return String(value || "").slice(0, max);
}

function fileIndexFrom(file) {
  const parsed = file.parsed || {};
  const patient = typeof parsed.patient === "string" ? parsed.patient : "";
  const diagnosis = typeof parsed.diagnosis === "string" ? parsed.diagnosis : "";
  const medications = typeof parsed.medications === "string" ? parsed.medications : "";
  const doctor = typeof parsed.doctor === "string" ? parsed.doctor : "";
  const note = typeof file.note === "string" ? file.note : "";
  const textHead = clipText(typeof file.text === "string" ? file.text : "", 400);
  return {
    id: file.id,
    name: file.name || "",
    nameLower: String(file.name || "").toLowerCase(),
    category: file.category || "",
    date: file.date || "",
    addedAt: file.addedAt || 0,
    language: file.language || "",
    matched: Boolean(parsed.matched),
    patient: clipText(patient, 80),
    patientLower: patient.toLowerCase(),
    note: clipText(note, 200),
    diagnosis: clipText(diagnosis, 180),
    medications: clipText(medications, 180),
    doctor: clipText(doctor, 80),
    search: [file.name, file.category, note, patient, doctor, diagnosis, medications, textHead].join(" ").toLowerCase(),
  };
}

async function patientByName(nameLower) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("patients", "readonly");
    const request = tx.objectStore("patients").index("nameLower").get(nameLower);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function touchPatient(name, delta) {
  const clean = String(name || "").trim();
  if (!clean) return null;
  const nameLower = clean.toLowerCase();
  const found = await patientByName(nameLower);
  const row = found || {
    id: uid(),
    name: clean,
    nameLower,
    note: "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    fileCount: 0,
  };
  row.updatedAt = Date.now();
  row.fileCount = Math.max(0, Number(row.fileCount || 0) + delta);
  await put("patients", row);
  return row;
}

function isUploadImage(blob) {
  return /^image\/(jpeg|png)$/.test(blob.type) || /\.(jpe?g|png)$/i.test(blob.name || "");
}

function isUploadDocument(blob) {
  return /pdf|text|csv|xml/.test(blob.type) || /\.(pdf|txt|csv|xml|html?|md)$/i.test(blob.name || "");
}

async function storeUpload(blob) {
  const today = $("file-date")?.value || todayValue();
  const language = $("file-lang")?.value || "ar";
  if (isUploadImage(blob)) {
    await saveFileRecord({
      id: uid(),
      name: blob.name || "xray.jpg",
      mime: blob.type || "image/jpeg",
      blob,
      category: "أشعة",
      date: today,
      note: "صورة أشعة",
      addedAt: Date.now(),
      text: "",
      language,
      parsed: { kind: "أشعة", patient: profile.fullName || "" },
    });
    await put("scans", {
      id: uid(),
      name: blob.name || "xray.jpg",
      mime: blob.type || "image/jpeg",
      blob,
      date: today,
      note: "من منطقة الرفع",
    });
    return true;
  }
  if (!isUploadDocument(blob)) return false;
  const read = await readMedicalFile(blob, language);
  await saveFileRecord({
    id: uid(),
    name: blob.name,
    mime: blob.type || "application/octet-stream",
    blob,
    category: read.parsed?.kind || $("file-category")?.value || "تقرير",
    date: read.parsed?.docDate || today,
    note: $("file-note")?.value.trim() || "",
    addedAt: Date.now(),
    text: read.text,
    german: read.german,
    language: read.language,
    parsed: { ...(read.parsed || {}), patient: read.parsed?.patient || profile.fullName || "" },
  });
  return true;
}

async function storeUploads(list) {
  let saved = 0;
  let skipped = 0;
  for (const blob of list) {
    if (await storeUpload(blob)) saved += 1;
    else skipped += 1;
  }
  if (saved) {
    notify(saved === 1 ? "حُفظ الملف على هذا الجهاز" : `حُفظ ${saved} ملفات على هذا الجهاز`, "save");
    await refresh();
  }
  if (skipped) toast("يُقبل PDF والنص وصور JPG أو PNG فقط");
}

let uploadPreviewUrls = [];

function renderUploadPreview() {
  const node = $("upload-preview");
  if (!node) return;
  uploadPreviewUrls.forEach((url) => URL.revokeObjectURL(url));
  uploadPreviewUrls = [];
  node.replaceChildren();
  for (const scan of [...scans].slice(-4)) {
    if (!scan?.blob) continue;
    const url = URL.createObjectURL(scan.blob);
    uploadPreviewUrls.push(url);
    const img = document.createElement("img");
    img.src = url;
    img.alt = scan.name || "أشعة";
    node.append(img);
  }
}

async function saveFileRecord(file) {
  await put("files", file);
  await put("fileIndex", fileIndexFrom(file));
  if (file.parsed?.patient) await touchPatient(file.parsed.patient, 1);
  fileTotal += 1;
}

async function loadFile(id) {
  if (!id) return null;
  const cached = fileCache.get(id);
  if (cached) return cached;
  const row = await getOne("files", id);
  if (!row) return null;
  fileCache.set(id, row);
  if (fileCache.size > 30) fileCache.delete(fileCache.keys().next().value);
  return row;
}

async function newestFile() {
  const page = await sliceStore("fileIndex", { index: "addedAt", direction: "prev", offset: 0, limit: 1 });
  if (!page.rows[0]) return null;
  return loadFile(page.rows[0].id);
}

async function readChunk(storeName, limit, afterKey) {
  const db = await openDb();
  const range = afterKey ? IDBKeyRange.lowerBound(afterKey, true) : null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).openCursor(range);
    const rows = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || rows.length >= limit) {
        resolve(rows);
        return;
      }
      rows.push(cursor.value);
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

async function ensurePatientIndex() {
  if (backfillRunning) return;
  const [stored, indexed] = await Promise.all([countStore("files"), countStore("fileIndex")]);
  fileTotal = stored;
  if (indexed >= stored) return;
  backfillRunning = true;
  try {
    let after = "";
    for (;;) {
      const chunk = await readChunk("files", 25, after);
      if (!chunk.length) break;
      after = chunk[chunk.length - 1].id;
      const indexes = [];
      for (const row of chunk) {
        const known = await getOne("fileIndex", row.id);
        if (known) continue;
        const opened = await unsealFile(row);
        indexes.push(fileIndexFrom(opened));
        if (opened.parsed?.patient) await touchPatient(opened.parsed.patient, 1);
      }
      await putMany("fileIndex", indexes);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    scheduleLists();
  } finally {
    backfillRunning = false;
  }
}

function indexAsFile(row) {
  return {
    id: row.id,
    name: row.name,
    note: row.note || row.patient || row.diagnosis || "",
    category: row.category,
    date: row.date,
    language: row.language,
    parsed: { matched: row.matched, patient: row.patient, doctor: row.doctor, diagnosis: row.diagnosis },
  };
}

function setPager(prefix, page, hasMore) {
  const label = document.getElementById(`${prefix}-page`);
  const prev = document.getElementById(`${prefix}-prev`);
  const next = document.getElementById(`${prefix}-next`);
  if (!label || !prev || !next) return;
  label.textContent = String(page + 1);
  prev.disabled = page <= 0;
  next.disabled = !hasMore;
}

function scheduleLists() {
  const token = ++listGeneration;
  renderPatients(token);
  renderFilesFromIndex(token);
  renderArchiveFromIndex(token);
  renderHomeFiles(token);
  refreshSnippets(token);
}

async function renderPatients(token) {
  const list = document.getElementById("patient-list");
  if (!list) return;
  const query = patientQuery;
  const page = await sliceStore("patients", {
    index: query ? "nameLower" : "updatedAt",
    direction: query ? "next" : "prev",
    range: query ? IDBKeyRange.bound(query, `${query}\uffff`) : null,
    offset: patientPage * PAGE_SIZE,
    limit: PAGE_SIZE,
  });
  if (token !== listGeneration) return;
  if (!query) patientTotal = await countStore("patients");
  list.innerHTML = page.rows.length
    ? page.rows.map((row) => `<li><div class="item"><div><h3>${escapeHtml(row.name)}</h3><p>${escapeHtml(row.note || "بدون ملاحظة")}</p><div class="meta"><span class="pill">${row.fileCount || 0} ملف</span></div></div><button type="button" class="danger" data-delete-patient="${row.id}">حذف الاسم</button></div></li>`).join("")
    : emptyItem(query ? "لا يوجد مريض بهذا الاسم." : "لا يوجد مرضى بعد.");
  setPager("patient", patientPage, page.hasMore);
}

async function renderFilesFromIndex(token) {
  const list = document.getElementById("file-list");
  if (!list) return;
  const categoryOnly = Boolean(fileCategory) && !fileQuery;
  const page = await sliceStore("fileIndex", {
    index: categoryOnly ? "category" : "addedAt",
    range: categoryOnly ? IDBKeyRange.only(fileCategory) : null,
    direction: "prev",
    offset: filePage * PAGE_SIZE,
    limit: PAGE_SIZE,
    test: fileQuery
      ? (row) => (!fileCategory || row.category === fileCategory) && String(row.search || "").includes(fileQuery)
      : null,
  });
  if (token !== listGeneration) return;
  fileTotal = await countStore("files");
  const stat = document.getElementById("stat-files");
  if (stat) stat.textContent = String(fileTotal);
  list.innerHTML = page.rows.length
    ? page.rows.map((row) => fileItem(indexAsFile(row), true)).join("")
    : emptyItem(fileQuery || fileCategory ? "لا توجد نتائج." : "لا توجد ملفات محفوظة.");
  setPager("file", filePage, page.hasMore);
}

async function renderHomeFiles(token) {
  const page = await sliceStore("fileIndex", { index: "addedAt", direction: "prev", offset: 0, limit: 4 });
  if (token !== listGeneration) return;
  const node = document.getElementById("home-files");
  if (!node) return;
  node.innerHTML = page.rows.length
    ? page.rows.map((row) => fileItem(indexAsFile(row), false)).join("")
    : emptyItem("لم يُحفظ أي ملف بعد.");
}

async function renderArchiveFromIndex(token) {
  const list = document.getElementById("archive-list");
  if (!list) return;
  const query = (document.getElementById("archive-search")?.value || "").trim().toLowerCase();
  const filtered = Boolean(query);
  const page = await sliceStore("fileIndex", {
    index: filtered ? "nameLower" : "addedAt",
    direction: "prev",
    offset: archivePage * PAGE_SIZE,
    limit: PAGE_SIZE,
    test: filtered ? (row) => String(row.search || "").includes(query) : null,
  });
  if (token !== listGeneration) return;
  list.innerHTML = page.rows.map((row) => `<li class="sensitive"><div class="item"><div><h3>${escapeHtml(row.name)}</h3><p>${escapeHtml(row.diagnosis || row.note || "بدون تشخيص مستخرج")}</p>
    <div class="meta"><span class="pill">${escapeHtml(LANG_PILL[row.language] || "ملف")}</span></div></div>
    <div class="actions"><button type="button" class="quiet" data-open="${row.id}">فتح</button><button type="button" class="danger" data-delete-file="${row.id}">حذف</button></div></div></li>`).join("") || emptyItem("لا تقارير محفوظة.");
  const recent = filtered ? page : await sliceStore("fileIndex", { index: "addedAt", direction: "prev", offset: 0, limit: PAGE_SIZE });
  for (const id of ["compare-a", "compare-b"]) {
    const select = document.getElementById(id);
    if (!select) continue;
    const current = select.value;
    select.innerHTML = recent.rows.map((row) => `<option value="${row.id}">${escapeHtml(row.name)}</option>`).join("");
    if (current) select.value = current;
  }
  setPager("archive", archivePage, page.hasMore);
}

async function refreshSnippets(token) {
  const page = await sliceStore("fileIndex", { index: "addedAt", direction: "prev", offset: 0, limit: 200 });
  if (token !== listGeneration) return;
  snippetMeds = page.rows.map((row) => row.medications).filter(Boolean).join(" · ");
  snippetDoctors = page.rows.map((row) => `${row.doctor || ""} ${row.diagnosis || ""}`).join(" ");
  renderHerbs();
  renderSpecialties();
}

function uid() {
  return crypto.randomUUID();
}

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => node.classList.remove("show"), 3200);
}

let audioCtx = null;

function audioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

async function enableSound() {
  const ctx = audioContext();
  const button = $("sound-enable");
  if (!ctx) {
    if (button) button.hidden = true;
    return false;
  }
  if (ctx.state === "suspended") await ctx.resume();
  const ready = ctx.state === "running";
  if (button) button.hidden = ready;
  return ready;
}

function chime(kind) {
  const ctx = audioContext();
  if (!ctx || ctx.state !== "running") return;
  const now = ctx.currentTime;
  const notes = kind === "save" ? [523.25, 659.25, 783.99] : [659.25, 783.99, 1046.5];
  notes.forEach((freq, index) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = now + index * 0.11;
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  });
}

function notify(message, kind) {
  toast(message);
  chime(kind);
}

function formatWhen(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ar", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "";
  return new Intl.DateTimeFormat("ar", { dateStyle: "medium" }).format(date);
}

function emptyItem(text) {
  return `<li class="empty">${text}</li>`;
}

let lockMode = "enter";
const LOCK_TEXT = {
  ar: { user: "اسم المستخدم", pass: "كلمة السر", enter: "دخول", create: "إنشاء كلمة السر", titleEnter: "دخول", titleCreate: "إنشاء حساب", lang: "اللغة", switchCreate: "إنشاء حساب", switchEnter: "لدي حساب", setupTitle: "بياناتك الطبية", setupHint: "أدخل بياناتك بعد كلمة السر. تُحفظ على هذا الجهاز وتُستخدم للفحوصات والملف الطبي.", name: "الاسم الكامل", age: "العمر", sex: "الجنس", female: "أنثى", male: "ذكر", weight: "الوزن (كغ)", height: "الطول (سم)", conditions: "الأمراض أو الحالات", setupSubmit: "إنشاء الملف الطبي", mismatch: "اسم المستخدم أو كلمة السر غير مطابقة", taken: "اسم المستخدم موجود" },
  de: { user: "Benutzername", pass: "Passwort", enter: "Anmelden", create: "Passwort anlegen", titleEnter: "Anmeldung", titleCreate: "Konto anlegen", lang: "Sprache", switchCreate: "Konto anlegen", switchEnter: "Ich habe ein Konto", setupTitle: "Medizinische Angaben", setupHint: "Diese Angaben kommen nach dem Passwort. Sie bleiben auf diesem Gerät und steuern Vorsorge und die Akte.", name: "Vollständiger Name", age: "Alter", sex: "Geschlecht", female: "Weiblich", male: "Männlich", weight: "Gewicht (kg)", height: "Größe (cm)", conditions: "Erkrankungen", setupSubmit: "Akte anlegen", mismatch: "Benutzername oder Passwort stimmt nicht", taken: "Dieser Benutzername ist schon vergeben" },
  uk: { user: "Ім'я користувача", pass: "Пароль", enter: "Увійти", create: "Створити пароль", titleEnter: "Вхід", titleCreate: "Створити обліковий запис", lang: "Мова", switchCreate: "Створити обліковий запис", switchEnter: "У мене є обліковий запис", setupTitle: "Медичні дані", setupHint: "Ці дані після пароля. Вони лишаються на цьому пристрої і керують оглядами та карткою.", name: "Повне ім'я", age: "Вік", sex: "Стать", female: "Жіноча", male: "Чоловіча", weight: "Вага (кг)", height: "Зріст (см)", conditions: "Захворювання", setupSubmit: "Створити картку", mismatch: "Ім'я або пароль не збігаються", taken: "Таке ім'я вже є" },
  tr: { user: "Kullanıcı adı", pass: "Parola", enter: "Giriş", create: "Parola oluştur", titleEnter: "Giriş", titleCreate: "Hesap oluştur", lang: "Dil", switchCreate: "Hesap oluştur", switchEnter: "Hesabım var", setupTitle: "Tıbbi bilgiler", setupHint: "Bu bilgiler paroladan sonra gelir. Bu cihazda kalır ve taramalar ile dosyayı yönlendirir.", name: "Tam ad", age: "Yaş", sex: "Cinsiyet", female: "Kadın", male: "Erkek", weight: "Kilo (kg)", height: "Boy (cm)", conditions: "Hastalıklar", setupSubmit: "Tıbbi dosya oluştur", mismatch: "Kullanıcı adı veya parola uyuşmuyor", taken: "Bu kullanıcı adı zaten var" },
  en: { user: "Username", pass: "Password", enter: "Log in", create: "Create password", titleEnter: "Log in", titleCreate: "Create account", lang: "Language", switchCreate: "Create account", switchEnter: "I have an account", setupTitle: "Your medical details", setupHint: "Enter these after the password. They stay on this device and drive screenings and the medical file.", name: "Full name", age: "Age", sex: "Sex", female: "Female", male: "Male", weight: "Weight (kg)", height: "Height (cm)", conditions: "Conditions", setupSubmit: "Create medical file", mismatch: "Username or password does not match", taken: "That username already exists" },
};

const MAP_TEXT = {
  ar: { title: "طبيب الأسرة", name: "الاسم", place: "مكان العيادة", save: "حفظ طبيب الأسرة", find: "ابحث عن اختصاصيين قريبين", key: "مفتاح خرائط Google (تدخله أنت)", hint: "البحث من الأطباء المحفوظين على هذا الجهاز ومن الحالات. ليس تحويلاً ولا يستخدم خرائط.", suggest: "اقتراح اختصاص حسب الحالات", none: "لا حالات محفوظة بعد من الخطوة الثانية.", nokey: "لا يوجد تطابق في القائمة المحفوظة.", saved: "حُفظ طبيب الأسرة", distance: "كم تقريباً", nophone: "لا هاتف محفوظ", ask: "هذا اقتراح للمناقشة مع طبيبك، وليس تحويلاً.", emptyDoctor: "لم يُحفظ طبيب أسرة بعد.", family: "طبيب الأسرة", dentistTitle: "طبيب الأسنان", phone: "الهاتف", address: "العنوان", dentistSave: "حفظ طبيب الأسنان", dentistDelete: "حذف طبيب الأسنان", specTitle: "أطباء مختصون", specialty: "التخصص", addDoctor: "إضافة طبيب", updateDoctor: "حفظ التعديل", cancel: "إلغاء", edit: "تعديل", remove: "حذف", maps: "اعرض في القائمة", savedDentist: "حُفظ طبيب الأسنان", savedSpec: "حُفظت قائمة الأطباء", emptySpec: "لا أطباء مختصين مضافين.", needName: "اكتب الاسم أولاً." },
  de: { title: "Hausarzt", name: "Name", place: "Praxisort", save: "Hausarzt speichern", find: "Fachärzte in der Nähe", key: "Google-Maps-Schlüssel (von Ihnen)", hint: "Die Suche nutzt die auf diesem Gerät gespeicherten Ärzte und die Angaben. Keine Überweisung und keine Karte.", suggest: "Fachvorschlag nach den Angaben", none: "Noch keine Erkrankungen aus Schritt zwei.", nokey: "Nichts passt zur gespeicherten Liste.", saved: "Hausarzt gespeichert", distance: "km ungefähr", nophone: "Keine Telefonnummer gespeichert", ask: "Nur ein Gesprächsvorschlag für Ihre Ärztin oder Ihren Arzt.", emptyDoctor: "Noch kein Hausarzt gespeichert.", family: "Hausarzt", dentistTitle: "Zahnarzt", phone: "Telefon", address: "Adresse", dentistSave: "Zahnarzt speichern", dentistDelete: "Zahnarzt löschen", specTitle: "Fachärzte", specialty: "Fachgebiet", addDoctor: "Arzt hinzufügen", updateDoctor: "Änderung speichern", cancel: "Abbrechen", edit: "Bearbeiten", remove: "Löschen", maps: "In der Liste zeigen", savedDentist: "Zahnarzt gespeichert", savedSpec: "Ärzte gespeichert", emptySpec: "Noch keine Fachärzte.", needName: "Zuerst den Namen eingeben." },
  en: { title: "Family doctor", name: "Name", place: "Clinic place", save: "Save family doctor", find: "Find nearby specialists", key: "Google Maps key (you enter it)", hint: "Search uses the doctors saved on this device and your conditions. It is not a referral and does not use a map.", suggest: "Specialty suggestion from conditions", none: "No conditions saved from step two yet.", nokey: "Nothing matched the saved list.", saved: "Family doctor saved", distance: "km approx.", nophone: "No phone saved", ask: "This is something to discuss with your doctor, not a referral.", emptyDoctor: "No family doctor saved yet.", family: "Family doctor", dentistTitle: "Dentist", phone: "Phone", address: "Address", dentistSave: "Save dentist", dentistDelete: "Delete dentist", specTitle: "Specialists", specialty: "Specialty", addDoctor: "Add doctor", updateDoctor: "Save changes", cancel: "Cancel", edit: "Edit", remove: "Delete", maps: "Show in the list", savedDentist: "Dentist saved", savedSpec: "Doctor list saved", emptySpec: "No specialists added.", needName: "Enter a name first." },
  uk: { title: "Сімейний лікар", name: "Ім'я", place: "Місце практики", save: "Зберегти лікаря", find: "Знайти фахівців поруч", key: "Ключ Google Maps (вводите ви)", hint: "Пошук використовує лікарів, збережених на цьому пристрої, і ваші стани. Це не направлення і не карта.", suggest: "Пропозиція фахівця за станами", none: "Ще немає станів із другого кроку.", nokey: "Немає збігу в збереженому списку.", saved: "Лікаря збережено", distance: "км приблизно", nophone: "Телефон не збережено", ask: "Це тема для лікаря, а не направлення.", emptyDoctor: "Сімейного лікаря ще не збережено.", family: "Сімейний лікар", dentistTitle: "Стоматолог", phone: "Телефон", address: "Адреса", dentistSave: "Зберегти стоматолога", dentistDelete: "Видалити стоматолога", specTitle: "Фахівці", specialty: "Спеціальність", addDoctor: "Додати лікаря", updateDoctor: "Зберегти зміни", cancel: "Скасувати", edit: "Змінити", remove: "Видалити", maps: "Показати в списку", savedDentist: "Стоматолога збережено", savedSpec: "Список лікарів збережено", emptySpec: "Фахівців ще немає.", needName: "Спочатку введіть ім'я." },
  tr: { title: "Aile hekimi", name: "Ad", place: "Muayene yeri", save: "Aile hekimini kaydet", find: "Yakındaki uzmanları bul", key: "Google Haritalar anahtarı (siz girersiniz)", hint: "Arama bu cihazda kayıtlı hekimleri ve durumları kullanır. Sevk değildir ve harita kullanmaz.", suggest: "Duruma göre uzman önerisi", none: "İkinci adımdan kayıtlı durum yok.", nokey: "Kayıtlı listede eşleşme yok.", saved: "Aile hekimi kaydedildi", distance: "km yaklaşık", nophone: "Kayıtlı telefon yok", ask: "Bu bir sevk değil, doktorunuzla konuşulacak bir öneridir.", emptyDoctor: "Aile hekimi henüz kaydedilmedi.", family: "Aile hekimi", dentistTitle: "Diş hekimi", phone: "Telefon", address: "Adres", dentistSave: "Diş hekimini kaydet", dentistDelete: "Diş hekimini sil", specTitle: "Uzmanlar", specialty: "Uzmanlık", addDoctor: "Hekim ekle", updateDoctor: "Değişikliği kaydet", cancel: "Vazgeç", edit: "Düzenle", remove: "Sil", maps: "Listede göster", savedDentist: "Diş hekimi kaydedildi", savedSpec: "Hekim listesi kaydedildi", emptySpec: "Eklenmiş uzman yok.", needName: "Önce adı yazın." },
};

function mapText() {
  const code = localStorage.getItem("khamis-ui-lang") || "en";
  const legacy = MAP_TEXT[code] || MAP_TEXT.en;
  return new Proxy(legacy, {
    get(target, prop) {
      if (typeof prop !== "string") return target[prop];
      if (typeof t === "function") {
        const value = t(prop);
        if (value && value !== prop) return value;
      }
      return target[prop];
    },
  });
}

function paintMaps(code) {
  const text = MAP_TEXT[code] || MAP_TEXT.ar;
  const title = document.querySelector("#hausarzt-form")?.closest(".panel")?.querySelector("h2");
  if (title) title.textContent = text.title;
  if ($("doctor-name-label")) $("doctor-name-label").textContent = text.name;
  if ($("doctor-place-label")) $("doctor-place-label").textContent = text.place;
  if ($("doctor-save")) $("doctor-save").textContent = text.save;
  if ($("find-specialists")) $("find-specialists").textContent = text.find;
  if ($("maps-key-label")) $("maps-key-label").textContent = text.key;
  if ($("maps-hint")) $("maps-hint").textContent = text.hint;
  if ($("suggest-title")) $("suggest-title").textContent = text.suggest;
  if ($("dentist-title")) $("dentist-title").textContent = text.dentistTitle;
  if ($("dentist-name-label")) $("dentist-name-label").textContent = text.name;
  if ($("dentist-phone-label")) $("dentist-phone-label").textContent = text.phone;
  if ($("dentist-address-label")) $("dentist-address-label").textContent = text.address;
  if ($("dentist-save")) $("dentist-save").textContent = text.dentistSave;
  if ($("dentist-delete")) $("dentist-delete").textContent = text.dentistDelete;
  if ($("dentist-maps")) $("dentist-maps").textContent = text.maps;
  if ($("specialist-form-title")) $("specialist-form-title").textContent = text.specTitle;
  if ($("spec-name-label")) $("spec-name-label").textContent = text.name;
  if ($("spec-specialty-label")) $("spec-specialty-label").textContent = text.specialty;
  if ($("spec-phone-label")) $("spec-phone-label").textContent = text.phone;
  if ($("spec-address-label")) $("spec-address-label").textContent = text.address;
  if ($("spec-save")) $("spec-save").textContent = editingSpecialistId ? text.updateDoctor : text.addDoctor;
  if ($("spec-cancel")) $("spec-cancel").textContent = text.cancel;
  renderSavedDoctors();
}

function renderSavedDoctors() {
  const list = $("saved-specialists");
  if (!list) return;
  const text = mapText();
  list.innerHTML = specialistList.length
    ? specialistList.map((item) => `<li><div class="item"><div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.specialty || "")}</p><p>${escapeHtml(item.phone || text.nophone)}</p><p>${escapeHtml(item.address || "")}</p></div><div class="actions"><button type="button" class="quiet" data-edit-spec="${escapeHtml(item.id)}">${escapeHtml(text.edit)}</button><button type="button" class="danger" data-delete-spec="${escapeHtml(item.id)}">${escapeHtml(text.remove)}</button><button type="button" class="quiet" data-map-spec="${escapeHtml(item.id)}">${escapeHtml(text.maps)}</button></div></div></li>`).join("")
    : emptyItem(text.emptySpec);
}

function openDoctorMap(query) {
  const needle = String(query || "").trim().toLowerCase();
  const rows = [];
  if (dentist.name) rows.push({ name: dentist.name, specialty: mapText().dentistTitle, phone: dentist.phone, address: dentist.address });
  specialistList.forEach((item) => rows.push(item));
  const found = needle
    ? rows.filter((item) => `${item.name} ${item.specialty || ""} ${item.address || ""}`.toLowerCase().split(/\s+/).some((word) => word.length > 2 && needle.includes(word)))
    : rows;
  renderLocalDoctors(found.length ? found : rows);
}

function paintLock(code) {
  const legacy = LOCK_TEXT[code] || LOCK_TEXT.en;
  const text = new Proxy(legacy, {
    get(target, prop) {
      if (typeof prop !== "string") return target[prop];
      if (typeof t === "function") {
        const value = t(prop);
        if (value && value !== prop) return value;
      }
      return target[prop];
    },
  });
  const user = $("lock-user-label");
  const pass = $("lock-pass-label");
  if (user) user.textContent = text.user;
  if (pass) pass.textContent = text.pass;
  if ($("lock-email-label")) $("lock-email-label").textContent = text.email || "Email";
  if ($("lock-email-row")) $("lock-email-row").hidden = false;
  if ($("lock-email")) {
    $("lock-email").required = lockMode === "create";
    const demoMail = (typeof accountList !== "undefined" ? accountList : []).find((item) => String(item.username || "").toLowerCase() === DEMO_USER)?.email || DEMO_EMAIL;
    if (!$("lock-email").value.trim()) $("lock-email").value = demoMail;
  }
  if ($("lock-form")) $("lock-form").dataset.mode = lockMode;
  if ($("lock-submit")) {
    $("lock-submit").hidden = lockMode !== "create" && lockMode !== "enter";
    $("lock-submit").textContent = lockMode === "create" ? text.create : text.enter;
  }
  if ($("lock-title")) $("lock-title").textContent = lockMode === "create" ? text.titleCreate : lockMode === "profile" ? text.setupTitle : text.titleEnter;
  if ($("lock-switch")) $("lock-switch").textContent = lockMode === "create" ? text.switchEnter : text.switchCreate;
  if ($("profile-setup-title")) $("profile-setup-title").textContent = text.setupTitle;
  if ($("profile-setup-hint")) $("profile-setup-hint").textContent = text.setupHint;
  if ($("setup-name-label")) $("setup-name-label").textContent = text.name;
  if ($("setup-age-label")) $("setup-age-label").textContent = text.age;
  if ($("setup-sex-label")) $("setup-sex-label").textContent = text.sex;
  if ($("setup-weight-label")) $("setup-weight-label").textContent = text.weight;
  if ($("setup-height-label")) $("setup-height-label").textContent = text.height;
  if ($("setup-conditions-label")) $("setup-conditions-label").textContent = text.conditions;
  if ($("setup-submit")) $("setup-submit").textContent = text.setupSubmit;
  const female = $("setup-sex")?.querySelector("option[value='f']");
  const male = $("setup-sex")?.querySelector("option[value='m']");
  if (female) female.textContent = text.female;
  if (male) male.textContent = text.male;
  document.querySelectorAll("#lock .lang-label").forEach((node) => {
    node.textContent = text.lang;
  });
  if ($("lock-form")) $("lock-form").hidden = lockMode === "profile";
  if ($("profile-setup")) $("profile-setup").hidden = lockMode !== "profile";
}

function mountLangSelects() {
  if (typeof LANGS === "undefined") return;
  const html = LANGS.map(([code, name]) => `<option value="${code}">${name}</option>`).join("");
  document.querySelectorAll("select.lang-select").forEach((sel) => {
    sel.innerHTML = html;
    sel.addEventListener("change", () => applyLanguage(sel.value));
  });
}

function applyLanguage(code) {
  if (typeof LANGS === "undefined" || !LANGS.some(([id]) => id === code)) code = "en";
  localStorage.setItem("khamis-ui-lang", code);
  document.documentElement.lang = code;
  document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
  document.title = t("brand");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    if (el.childElementCount === 0) el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("select.lang-select").forEach((sel) => { sel.value = code; });
  paintLock(code);
  paintMaps(code);
  const fileLang = $("file-lang");
  if (fileLang && [...fileLang.options].some((option) => option.value === code)) fileLang.value = code;
  if ($("specialty-lang") && [...$("specialty-lang").options].some((option) => option.value === code)) {
    $("specialty-lang").value = code;
    $("specialty-lang").dispatchEvent(new Event("change"));
  }
  if ($("translate-lang") && [...$("translate-lang").options].some((option) => option.value === code)) $("translate-lang").value = code;
  if (!document.body.classList.contains("locked") && typeof render === "function") render();
}

function showView(name) {
  document.querySelectorAll(".view").forEach((view) => {
    view.hidden = view.id !== `view-${name}`;
  });
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === name);
  });
}

function trackViewer(blob) {
  if (viewerUrl) URL.revokeObjectURL(viewerUrl);
  viewerUrl = URL.createObjectURL(blob);
  return viewerUrl;
}

function fileItem(file, withActions) {
  const actions = withActions
    ? `<div class="actions">
        <button type="button" class="quiet" data-open="${file.id}">فتح</button>
        <button type="button" class="quiet" data-download="${file.id}">تنزيل</button>
        <button type="button" class="danger" data-delete-file="${file.id}">حذف</button>
      </div>`
    : "";
  return `<li>
    <div class="item">
      <div>
        <h3>${escapeHtml(file.name)}</h3>
        <p>${escapeHtml(file.note || fileSummary(file) || "بدون ملاحظة")}</p>
        <div class="meta">
          <span class="pill">${escapeHtml(file.category)}</span>
          <span class="pill">${escapeHtml(formatDay(file.date))}</span>
          ${LANG_PILL[file.language] && file.parsed?.matched ? `<span class="pill ok">${LANG_PILL[file.language]}</span>` : ""}
        </div>
      </div>
      ${actions}
    </div>
  </li>`;
}

function appointmentItem(appt, withActions) {
  const when = new Date(appt.when).getTime();
  const soon = !appt.done && when - Date.now() < 1000 * 60 * 60 * 48 && when >= Date.now() - 1000 * 60 * 60;
  const late = !appt.done && when < Date.now();
  const status = appt.done
    ? `<span class="pill ok">${escapeHtml(t("donePill"))}</span>`
    : late
      ? `<span class="pill warn">${escapeHtml(t("latePill"))}</span>`
      : soon
        ? `<span class="pill warn">${escapeHtml(t("soonPill"))}</span>`
        : "";
  const actions = withActions
    ? `<div class="actions">
        <button type="button" class="quiet" data-toggle="${appt.id}">${appt.done ? escapeHtml(t("undo")) : escapeHtml(t("donePill"))}</button>
        <button type="button" class="danger" data-delete-appt="${appt.id}">${escapeHtml(t("medDelete"))}</button>
      </div>`
    : "";
  const detail = [appt.doctor, appt.place, appt.note].filter(Boolean).map(escapeHtml).join(" · ");
  return `<li class="${late && !appt.done ? "alert-item" : ""}">
    <div class="item">
      <div>
        <h3>${escapeHtml(appt.title)}</h3>
        <p>${escapeHtml(formatWhen(appt.when))}${detail ? " · " + detail : ""}</p>
        <div class="meta">${status}<span class="pill">${escapeHtml(t("remindPrefix"))}: ${escapeHtml(remindLabel(appt.remind))}</span></div>
      </div>
      ${actions}
    </div>
  </li>`;
}

function remindLabel(minutes) {
  const labels = { 0: t("lead0"), 30: t("lead30"), 60: t("lead60"), 1440: t("leadDay"), 2880: t("lead2"), 10080: t("leadWeek") };
  return labels[Number(minutes)] || t("remindPrefix");
}

function fileSummary(file) {
  const parsed = file.parsed || {};
  return [parsed.patient, parsed.doctor, parsed.diagnosis].filter(Boolean).join(" · ");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pendingAppointments() {
  return appointments
    .filter((appt) => !appt.done)
    .sort((a, b) => new Date(a.when) - new Date(b.when));
}

function render() {
  const pending = pendingAppointments();
  const now = Date.now();
  const upcoming = pending.filter((appt) => new Date(appt.when).getTime() >= now);
  const soon = upcoming.filter((appt) => new Date(appt.when).getTime() - now <= 48 * 60 * 60 * 1000);

  $("stat-files").textContent = String(fileTotal);
  $("stat-upcoming").textContent = String(upcoming.length);
  $("stat-soon").textContent = String(soon.length);

  const due = upcoming.filter((appt) => reminderDue(appt));
  $("alert-panel").hidden = due.length === 0;
  $("alert-list").innerHTML = due.map((appt) => appointmentItem(appt, false)).join("");

  $("home-appointments").innerHTML = pending.length
    ? pending.slice(0, 4).map((appt) => appointmentItem(appt, false)).join("")
    : emptyItem("لا توجد مواعيد قادمة.");
  scheduleLists();

  const showDone = $("show-done").checked;
  const visibleAppts = appointments
    .filter((appt) => showDone || !appt.done)
    .sort((a, b) => new Date(a.when) - new Date(b.when));
  $("appt-list").innerHTML = visibleAppts.length
    ? visibleAppts.map((appt) => appointmentItem(appt, true)).join("")
    : emptyItem(t("apptEmpty"));

  maybeNotify(due);
  renderReminders();
  renderScreenings();
  renderLabs();
  renderAok();
  renderHerbs();
  renderSpecialties();
  renderScans();
  renderHomeDoctor();
  renderMeds();
  renderContacts();
  renderUploadPreview();
  if (typeof renderBilling === "function") renderBilling();
  syncProfileForm();
  fireDueReminders();
  fireMeds();
}

function reminderDue(appt) {
  const when = new Date(appt.when).getTime();
  const lead = Number(appt.remind || 0) * 60 * 1000;
  return when - lead <= Date.now() && when + 60 * 60 * 1000 >= Date.now();
}

async function maybeNotify(due) {
  for (const appt of due) {
    const stamp = `${appt.when}|${appt.remind}`;
    if (appt.notifiedFor === stamp) continue;
    appt.notifiedFor = stamp;
    notify(`تذكير: ${appt.title}`, "remind");
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(`تذكير: ${appt.title}`, {
        body: `${formatWhen(appt.when)}${appt.place ? " · " + appt.place : ""}`,
        lang: "ar",
      });
    }
    await put("appointments", appt);
  }
}

async function refresh() {
  const [nextAppointments, nextReminders, nextScreenings, nextLabs, nextTasks, nextScans, settings, storedFiles] =
    await Promise.all([
      getAll("appointments"),
      getAll("reminders"),
      getAll("screenings"),
      getAll("labs"),
      getAll("labTasks"),
      getAll("scans"),
      getAll("settings"),
      countStore("files"),
    ]);
  fileTotal = storedFiles;
  files = [];
  appointments = nextAppointments;
  reminders = nextReminders;
  screeningState = nextScreenings;
  labs = nextLabs;
  labTasks = nextTasks;
  scans = nextScans;
  profile = { birthDate: "", sex: "any", ...(settings.find((item) => item.id === "profile") || {}) };
  hausarzt = { name: "", place: "", ...(settings.find((item) => item.id === "hausarzt") || {}) };
  mapsKey = (settings.find((item) => item.id === "maps") || {}).apiKey || "";
  dentist = { name: "", phone: "", address: "", ...(settings.find((item) => item.id === "dentist") || {}) };
  specialistList = (settings.find((item) => item.id === "specialists") || {}).list || [];
  meds = (settings.find((item) => item.id === "meds") || {}).list || [];
  contacts = (settings.find((item) => item.id === "contacts") || {}).list || [];
  bonusEntries = (settings.find((item) => item.id === "bonus") || {}).entries || [];
  herbNotes = (settings.find((item) => item.id === "herbs") || {}).note || "";
  aokPhone = (settings.find((item) => item.id === "hotline") || {}).phone || "";
  aiSettings = {
    apiUrl: "",
    apiKey: "",
    model: "gpt-4o-mini",
    ...(settings.find((item) => item.id === "ai") || {}),
  };
  render();
  ensurePatientIndex().catch((error) => console.error(error));
}

function openViewer(file) {
  if (!file) return;
  const body = $("viewer-body");
  body.replaceChildren();
  $("viewer-title").textContent = file.name;
  appendExtract(body, file);
  const url = trackViewer(file.blob);
  if (file.mime.startsWith("image/")) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = file.name;
    body.append(img);
  } else if (file.mime === "application/pdf") {
    const frame = document.createElement("iframe");
    frame.src = url;
    frame.title = file.name;
    body.append(frame);
  } else if (!file.text) {
    const note = document.createElement("p");
    note.textContent = "هذا النوع لا يُعرض داخل الصفحة. يمكنك تنزيله من قائمة الملفات.";
    body.append(note);
  }
  $("viewer").showModal();
}

function appendExtract(body, file) {
  if (!file.text && !file.parsed?.patient && !file.parsed?.diagnosis) return;
  const block = document.createElement("section");
  block.className = "extract";
  const title = document.createElement("h3");
  const langName = LANG_NAME[file.language] || "";
  title.textContent = file.parsed?.matched && langName ? `محتوى مستخرج من ملف ${langName}` : "نص مستخرج من الملف";
  block.append(title);
  const rows = [
    ["المريض", file.parsed?.patient],
    ["تاريخ الميلاد", file.parsed?.birthDate],
    ["تاريخ المستند", file.parsed?.docDate],
    ["الطبيب", file.parsed?.doctor],
    ["الجهة", file.parsed?.facility],
    ["التشخيص الوارد في الملف", file.parsed?.diagnosis],
    ["الأدوية الواردة في الملف", file.parsed?.medications],
    ["العمر المستخرج", file.parsed?.age],
  ].filter((row) => row[1]);
  if (rows.length) {
    const list = document.createElement("dl");
    for (const [label, value] of rows) {
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.textContent = value;
      list.append(term, detail);
    }
    block.append(list);
  }
  if (file.text) {
    const pre = document.createElement("pre");
    pre.textContent = file.text.slice(0, 4000);
    block.append(pre);
  }
  body.append(block);
}

function downloadFile(file) {
  if (!file?.blob) return;
  const url = URL.createObjectURL(file.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function registerSubscriber(email, name) {
  fetch("/api/directory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, name }),
  }).catch(() => {});
}

function bind() {
  if ($("rate-form")) {
    $("rate-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const score = Number($("rate-score").value);
      try {
        const response = await fetch("/api/directory", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "rating", score }),
        });
        if (!response.ok) throw new Error("rate");
        toast(t("rateSend"));
      } catch (error) {
        toast(t("rateTitle"));
      }
    });
  }
  document.body.addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-view]");
    if (tab) {
      if (tab.dataset.view === "help") {
        $("help-dialog").showModal();
        return;
      }
      showView(tab.dataset.view);
      return;
    }
    const openId = event.target.closest("[data-open]")?.dataset.open;
    if (openId) {
      openViewer(await loadFile(openId));
      return;
    }
    const downloadId = event.target.closest("[data-download]")?.dataset.download;
    if (downloadId) {
      downloadFile(await loadFile(downloadId));
      return;
    }
    const deletePatientId = event.target.closest("[data-delete-patient]")?.dataset.deletePatient;
    if (deletePatientId && confirm("حذف الاسم من قائمة المرضى؟ الملفات تبقى محفوظة.")) {
      await remove("patients", deletePatientId);
      toast("حُذف الاسم");
      scheduleLists();
      return;
    }
    const deleteFileId = event.target.closest("[data-delete-file]")?.dataset.deleteFile;
    if (deleteFileId && confirm("حذف هذا الملف من الجهاز؟")) {
      const indexed = await getOne("fileIndex", deleteFileId);
      await remove("files", deleteFileId);
      await remove("fileIndex", deleteFileId);
      fileCache.delete(deleteFileId);
      if (indexed?.patient) await touchPatient(indexed.patient, -1);
      fileTotal = Math.max(0, fileTotal - 1);
      toast("حُذف الملف");
      await refresh();
      return;
    }
    const toggleId = event.target.closest("[data-toggle]")?.dataset.toggle;
    if (toggleId) {
      const appt = appointments.find((item) => item.id === toggleId);
      appt.done = !appt.done;
      await put("appointments", appt);
      await refresh();
      return;
    }
    const deleteApptId = event.target.closest("[data-delete-appt]")?.dataset.deleteAppt;
    if (deleteApptId && confirm("حذف هذا الموعد؟")) {
      await remove("appointments", deleteApptId);
      toast("حُذف الموعد");
      await refresh();
      return;
    }
    const deleteScanId = event.target.closest("[data-delete-scan]")?.dataset.deleteScan;
    if (deleteScanId && confirm("حذف هذه الصورة من الجهاز؟")) {
      await remove("scans", deleteScanId);
      toast("حُذفت الصورة");
      await refresh();
      return;
    }
    const mapId = event.target.closest("[data-map]")?.dataset.map;
    if (mapId) {
      await openMaps(mapId);
      return;
    }
    const deleteMedId = event.target.closest("[data-delete-med]")?.dataset.deleteMed;
    if (deleteMedId) {
      meds = meds.filter((item) => item.id !== deleteMedId);
      await put("settings", { id: "meds", list: meds });
      renderMeds();
      return;
    }
    const deleteSosId = event.target.closest("[data-delete-sos]")?.dataset.deleteSos;
    if (deleteSosId) {
      contacts = contacts.filter((item) => item.id !== deleteSosId);
      await put("settings", { id: "contacts", list: contacts });
      renderContacts();
      return;
    }
    const deleteReminderId = event.target.closest("[data-delete-reminder]")?.dataset.deleteReminder;
    if (deleteReminderId && confirm("حذف هذا التذكير؟")) {
      await remove("reminders", deleteReminderId);
      toast("حُذف التذكير");
      await refresh();
      return;
    }
    const screeningDone = event.target.closest("[data-screening-done]")?.dataset.screeningDone;
    if (screeningDone) {
      await markScreening(screeningDone);
      return;
    }
    const screeningRemind = event.target.closest("[data-screening-remind]")?.dataset.screeningRemind;
    if (screeningRemind) {
      const item = SCREENINGS.find((entry) => entry.id === screeningRemind);
      const saved = savedScreening(screeningRemind);
      await rememberNext(item.ar, saved.nextDue, "screening");
      return;
    }
    const labDone = event.target.closest("[data-lab-done]")?.dataset.labDone;
    if (labDone) {
      await markLabTask(labDone);
      return;
    }
    const labRemind = event.target.closest("[data-lab-remind]")?.dataset.labRemind;
    if (labRemind) {
      const item = labTest(labRemind);
      const saved = savedLabTask(labRemind);
      await rememberNext(`${item.ar}${item.aok ? " (فحص مشمول عادة)" : ""}`, saved.nextDue, "lab");
    }
  });

  $("file-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = $("file-input");
    const blob = input.files[0];
    if (!blob) return;
    const read = pendingRead || (await readMedicalFile(blob, $("file-lang").value));
    await saveFileRecord({
      id: uid(),
      name: blob.name,
      mime: blob.type || "application/octet-stream",
      blob,
      category: $("file-category").value,
      date: $("file-date").value,
      note: $("file-note").value.trim(),
      addedAt: Date.now(),
      text: read.text,
      german: read.german,
      language: read.language,
      parsed: read.parsed,
    });
    if (read.parsed?.birthDate && !profile.birthDate) {
      profile = { ...profile, id: "profile", birthDate: read.parsed.birthDate, sex: read.parsed.sex || profile.sex || "any" };
      await put("settings", profile);
    }
    pendingRead = null;
    event.target.reset();
    $("file-lang").value = read.language || "ar";
    $("file-date").value = todayValue();
    $("file-readout").hidden = true;
    $("file-readout").replaceChildren();
    notify(read.parsed?.matched ? "حُفظ الملف والنص المستخرج على هذا الجهاز" : "حُفظ الملف على هذا الجهاز", "save");
    await refresh();
  });

  $("file-input").addEventListener("change", async () => {
    const blob = $("file-input").files[0];
    pendingRead = null;
    $("file-readout").hidden = true;
    $("file-readout").replaceChildren();
    if (!blob) return;
    const readable = /pdf|text|xml/.test(blob.type) || /\.(pdf|txt|csv|xml|html?|md)$/i.test(blob.name);
    if (!readable) return;
    const read = await readMedicalFile(blob, $("file-lang").value);
    pendingRead = read;
    if (read.parsed.docDate && (!$("file-date").value || $("file-date").value === todayValue())) {
      $("file-date").value = read.parsed.docDate;
    }
    if (read.parsed.kind) $("file-category").value = read.parsed.kind;
    showReadout(read);
  });

  $("appt-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    await put("appointments", {
      id: uid(),
      title: $("appt-title").value.trim(),
      doctor: $("appt-doctor").value.trim(),
      place: $("appt-place").value.trim(),
      when: $("appt-when").value,
      remind: Number($("appt-remind").value),
      note: $("appt-note").value.trim(),
      done: false,
      notifiedFor: "",
    });
    event.target.reset();
    $("appt-remind").value = "1440";
    toast(t("savedLocal"));
    await refresh();
  });

  $("file-lang").addEventListener("change", async () => {
    const blob = $("file-input").files[0];
    if (!blob) return;
    const read = await readMedicalFile(blob, $("file-lang").value);
    pendingRead = read;
    showReadout(read);
  });

  $("reminder-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    await put("reminders", {
      id: uid(),
      title: $("reminder-title").value.trim(),
      when: `${$("reminder-date").value}T${$("reminder-time").value}`,
      kind: $("reminder-kind").value,
      done: false,
      notifiedFor: "",
    });
    event.target.reset();
    $("reminder-time").value = "09:00";
    $("reminder-date").value = todayValue();
    toast(t("savedLocal"));
    await refresh();
  });

  if ($("med-form")) {
    $("med-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      meds.push({ id: uid(), name: $("med-name").value.trim(), time: $("med-time").value, note: $("med-note").value.trim(), notifiedDay: "" });
      await put("settings", { id: "meds", list: meds });
      event.target.reset();
      $("med-time").value = "08:00";
      toast(t("savedLocal"));
      renderMeds();
    });
  }
  if ($("symptom-form")) {
    $("symptom-form").addEventListener("submit", (event) => {
      event.preventDefault();
      checkSymptoms($("symptom-text").value);
    });
  }
  if ($("contact-form")) {
    $("contact-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      contacts.push({ id: uid(), name: $("sos-name").value.trim(), phone: $("sos-phone").value.trim() });
      await put("settings", { id: "contacts", list: contacts });
      event.target.reset();
      toast(t("savedLocal"));
      renderContacts();
    });
  }

  $("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    profile = {
      id: "profile",
      birthDate: $("profile-birth").value,
      sex: $("profile-sex").value,
    };
    await put("settings", profile);
    toast("حُفظت بيانات العمر");
    render();
  });

  $("lab-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const testId = $("lab-test").value;
    const value = Number($("lab-value").value);
    await put("labs", {
      id: uid(),
      testId,
      value,
      date: $("lab-date").value,
    });
    const test = labTest(testId);
    const hit = typeof compareLab === "function" ? compareLab(test?.en || test?.ar || testId, value) : null;
    if (hit) {
      const word = hit.flag === "high" ? t("rangeHigh") : hit.flag === "low" ? t("rangeLow") : t("rangeOk");
      const code = localStorage.getItem("khamis-ui-lang") || "en";
      toast(`${code === "ar" ? hit.ar : hit.en}: ${word}`);
    }
    $("lab-value").value = "";
    toast("حُفظت النتيجة");
    await refresh();
  });

  $("lab-paste-add").addEventListener("click", async () => {
    const found = extractLabs($("lab-paste").value);
    if (!found.length) {
      toast("لم أجد قيماً معروفة في النص");
      return;
    }
    const date = $("lab-date").value || todayValue();
    for (const item of found) {
      await put("labs", { id: uid(), testId: item.testId, value: item.value, date });
    }
    toast(`أُضيفت ${found.length} قيم`);
    await refresh();
  });

  $("lab-summary").addEventListener("click", () => {
    const node = $("lab-summary-text");
    node.hidden = false;
    node.textContent = labSummary();
  });

  $("ai-save").addEventListener("click", async () => {
    aiSettings = {
      id: "ai",
      apiUrl: $("ai-url").value.trim(),
      apiKey: $("ai-key").value.trim(),
      model: $("ai-model").value.trim() || "gpt-4o-mini",
    };
    await put("settings", aiSettings);
    toast("حُفظ إعداد المساعدة على هذا الجهاز");
  });
  $("ai-summary").addEventListener("click", () => runAssist("summary"));
  $("ai-screen").addEventListener("click", () => runAssist("screen"));
  $("ai-meds").addEventListener("click", () => runAssist("meds"));
  $("ai-guide").addEventListener("click", () => runAssist("guide"));
  $("ai-specialty").addEventListener("click", () => runAssist("specialty"));
  $("ai-diseases").addEventListener("click", () => runAssist("diseases"));
  $("ai-drug-compare").addEventListener("click", () => runAssist("drugs"));
  $("ai-classes").addEventListener("click", () => runAssist("classes"));
  $("ai-labs").addEventListener("click", async () => {
    const local = labAnalysisText();
    const output = $("ai-output");
    output.textContent = local;
    const key = (aiSettings.apiKey || "").trim();
    if (!key) return;
    output.textContent = `${local}\n\nجارٍ تلخيص الاتجاه للمناقشة مع الطبيب…`;
    try {
      const response = await fetch(chatEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: aiSettings.model || "gpt-4o-mini",
          messages: [
            { role: "system", content: "لخّص اتجاه الأرقام بالعربية واقترح أسئلة لطرحها على الطبيب. ممنوع: التشخيص، اسم مرض كاستنتاج، اسم دواء، وأي جرعة أو رقم علاج. إذا لم تستطع الالتزام فاكتب فقط: ناقش هذه الأرقام مع طبيبك." },
            { role: "user", content: local },
          ],
        }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      const text = data.choices?.[0]?.message?.content || "";
      const unsafe = /\d+\s*(mg|µg|mcg|ملغ|وحدة|iu|ie)\b/i.test(text);
      output.textContent = unsafe
        ? `${local}\n\nأُبقي الملخص المحلي لأن الرد احتوى على جرعة.`
        : `${NOT_DIAGNOSIS}\n\n${text}`;
    } catch (error) {
      console.error(error);
      output.textContent = `${local}\n\nتعذر استخدام المفتاح. بقي الملخص المحلي.`;
    }
  });
  $("ai-compare").addEventListener("click", async () => {
    const recent = await sliceStore("fileIndex", { index: "addedAt", direction: "prev", offset: 0, limit: 8 });
    const docs = [];
    for (const row of recent.rows) {
      if (docs.length === 2) break;
      const file = await loadFile(row.id);
      if (file?.text || file?.parsed?.diagnosis || file?.parsed?.patient) docs.push(file);
    }
    let text = "يلزم تقريران فيهما نص مستخرج للمقارنة.";
    if (docs.length === 2) {
      const rows = compareReports(docs[0], docs[1]);
      text = rows.map((row) => `${row.label}\nإضافة: ${row.added.join(" · ") || "لا إضافة"}\nحذف: ${row.removed.join(" · ") || "لا حذف"}`).join("\n\n");
    }
    const pictures = [...scans].slice(-2);
    const imageNote = pictures.length
      ? `\n\nصور أشعة للعرض فقط: ${pictures.map((item) => item.name || item.date).join(" · ")}. هذه مقارنة بصرية، والمتصفح لا يقرأ الأشعة تشخيصياً.`
      : "\n\nلا توجد صورة أشعة محفوظة بعد.";
    $("ai-output").textContent = `${text}${imageNote}`;
    const box = $("ai-images");
    box.replaceChildren();
    for (const scan of pictures) {
      if (!scan?.blob) continue;
      const img = document.createElement("img");
      img.src = URL.createObjectURL(scan.blob);
      img.alt = scan.name || "أشعة";
      box.append(img);
    }
  });

  let listTimer = 0;
  const queueLists = (reset) => {
    clearTimeout(listTimer);
    listTimer = setTimeout(() => {
      if (reset === "files") filePage = 0;
      if (reset === "archive") archivePage = 0;
      if (reset === "patients") patientPage = 0;
      scheduleLists();
    }, 160);
  };
  $("file-search").addEventListener("input", () => {
    fileQuery = $("file-search").value.trim().toLowerCase();
    queueLists("files");
  });
  $("file-filter").addEventListener("change", () => {
    fileCategory = $("file-filter").value;
    queueLists("files");
  });
  $("archive-search").addEventListener("input", () => queueLists("archive"));
  $("patient-search").addEventListener("input", () => {
    patientQuery = $("patient-search").value.trim().toLowerCase();
    queueLists("patients");
  });
  $("patient-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = $("patient-name").value.trim();
    if (!name) return;
    const note = $("patient-note").value.trim();
    const existing = await patientByName(name.toLowerCase());
    if (existing) {
      existing.note = note || existing.note;
      existing.updatedAt = Date.now();
      await put("patients", existing);
    } else {
      await put("patients", {
        id: uid(),
        name,
        nameLower: name.toLowerCase(),
        note,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        fileCount: 0,
      });
    }
    event.target.reset();
    patientPage = 0;
    toast("حُفظ المريض على هذا الجهاز");
    scheduleLists();
  });
  for (const [prefix, bag] of [
    ["patient", () => patientPage],
    ["file", () => filePage],
    ["archive", () => archivePage],
  ]) {
    $(`${prefix}-prev`).addEventListener("click", () => {
      if (prefix === "patient") patientPage = Math.max(0, patientPage - 1);
      if (prefix === "file") filePage = Math.max(0, filePage - 1);
      if (prefix === "archive") archivePage = Math.max(0, archivePage - 1);
      scheduleLists();
    });
    $(`${prefix}-next`).addEventListener("click", () => {
      if (prefix === "patient") patientPage += 1;
      if (prefix === "file") filePage += 1;
      if (prefix === "archive") archivePage += 1;
      scheduleLists();
    });
    bag();
  }
  $("specialty-lang").addEventListener("change", () => renderSpecialties());
  $("logout").addEventListener("click", logout);
  $("hausarzt-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    hausarzt = { id: "hausarzt", name: $("hausarzt-name").value.trim(), place: $("hausarzt-place").value.trim() };
    await put("settings", hausarzt);
    const typedKey = $("maps-key")?.value.trim();
    if (typedKey) {
      mapsKey = typedKey;
      await put("settings", { id: "maps", apiKey: typedKey });
    }
    toast(mapText().saved);
    renderHomeDoctor();
    if (hausarzt.name) await findSpecialists();
  });
  $("find-specialists").addEventListener("click", () => findSpecialists());
  if ($("dentist-form")) {
    $("dentist-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      dentist = { id: "dentist", name: $("dentist-name").value.trim(), phone: $("dentist-phone").value.trim(), address: $("dentist-address").value.trim() };
      if (!dentist.name) return toast(mapText().needName);
      await put("settings", dentist);
      toast(mapText().savedDentist);
    });
    $("dentist-delete").addEventListener("click", async () => {
      dentist = { id: "dentist", name: "", phone: "", address: "" };
      await put("settings", dentist);
      $("dentist-name").value = "";
      $("dentist-phone").value = "";
      $("dentist-address").value = "";
      toast(mapText().dentistDelete);
    });
    $("dentist-maps").addEventListener("click", () => openDoctorMap(`${$("dentist-name").value} ${$("dentist-address").value} Zahnarzt`));
  }
  if ($("specialist-form")) {
    $("specialist-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const row = {
        id: editingSpecialistId || uid(),
        name: $("spec-name").value.trim(),
        specialty: $("spec-specialty").value.trim(),
        phone: $("spec-phone").value.trim(),
        address: $("spec-address").value.trim(),
      };
      if (!row.name) return toast(mapText().needName);
      specialistList = editingSpecialistId
        ? specialistList.map((item) => item.id === editingSpecialistId ? row : item)
        : specialistList.concat(row);
      editingSpecialistId = "";
      await put("settings", { id: "specialists", list: specialistList });
      event.target.reset();
      if ($("spec-cancel")) $("spec-cancel").hidden = true;
      toast(mapText().savedSpec);
      renderSavedDoctors();
    });
    $("spec-cancel").addEventListener("click", () => {
      editingSpecialistId = "";
      $("specialist-form").reset();
      $("spec-cancel").hidden = true;
      if ($("spec-save")) $("spec-save").textContent = mapText().addDoctor;
    });
    $("saved-specialists").addEventListener("click", async (event) => {
      const edit = event.target.closest("[data-edit-spec]");
      const remove = event.target.closest("[data-delete-spec]");
      const map = event.target.closest("[data-map-spec]");
      if (edit) {
        const item = specialistList.find((row) => row.id === edit.dataset.editSpec);
        if (!item) return;
        editingSpecialistId = item.id;
        $("spec-name").value = item.name || "";
        $("spec-specialty").value = item.specialty || "";
        $("spec-phone").value = item.phone || "";
        $("spec-address").value = item.address || "";
        $("spec-cancel").hidden = false;
        $("spec-save").textContent = mapText().updateDoctor;
      }
      if (remove) {
        specialistList = specialistList.filter((row) => row.id !== remove.dataset.deleteSpec);
        await put("settings", { id: "specialists", list: specialistList });
        renderSavedDoctors();
      }
      if (map) {
        const item = specialistList.find((row) => row.id === map.dataset.mapSpec);
        if (item) openDoctorMap(`${item.name} ${item.specialty} ${item.address}`);
      }
    });
  }
  $("bonus-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    bonusEntries.push({ title: $("bonus-title").value.trim(), points: Number($("bonus-points").value), date: todayValue() });
    await put("settings", { id: "bonus", entries: bonusEntries });
    event.target.reset();
    renderAok();
  });
  $("hotline-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    aokPhone = $("aok-phone").value.trim();
    await put("settings", { id: "hotline", phone: aokPhone });
    toast("حُفظ الرقم على هذا الجهاز");
  });
  $("herb-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    herbNotes = $("herb-note").value.trim();
    await put("settings", { id: "herbs", note: herbNotes });
    toast("حُفظت الملاحظة");
  });
  $("compare-run").addEventListener("click", async () => {
    const left = await loadFile($("compare-a").value);
    const right = await loadFile($("compare-b").value);
    if (!left || !right) {
      toast("اختر تقريرين من القائمة");
      return;
    }
    const rows = compareReports(left, right);
    $("compare-output").innerHTML = rows.map((row) => `<div><strong>${escapeHtml(row.label)}</strong><div class="diff-add">${row.added.map(escapeHtml).join(" · ") || "لا إضافة"}</div><div class="diff-del">${row.removed.map(escapeHtml).join(" · ") || "لا حذف"}</div></div>`).join("");
  });
  $("translate-run").addEventListener("click", () => runAssist("translate"));
  $("scan-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const date = $("scan-date").value;
    const note = $("scan-note").value.trim();
    const picked = [...$("scan-files").files];
    for (const blob of picked) {
      await put("scans", {
        id: uid(),
        name: blob.name,
        mime: blob.type || "image/*",
        blob,
        date,
        note,
      });
    }
    event.target.reset();
    $("scan-date").value = todayValue();
    toast("حُفظت صور الأشعة على هذا الجهاز");
    await refresh();
  });
  $("scan-note-btn").addEventListener("click", () => {
    const dates = [...new Set(scans.map((item) => item.date))].sort();
    $("scan-output").textContent = dates.length < 2
      ? "احفظ صورتين على الأقل من تاريخين مختلفين للمقارنة."
      : `مقارنة بصرية بين ${dates[0]} و${dates[dates.length - 1]}. المتصفح لا يقرأ الأشعة ولا يصف فرقاً طبياً. أي اختلاف يقرره طبيب الأشعة.`;
  });
  mountLangSelects();
  const openHelp = () => $("help-dialog").showModal();
  $("open-help").addEventListener("click", openHelp);
  $("open-help-lock").addEventListener("click", openHelp);
  $("help-close").addEventListener("click", () => $("help-dialog").close());
  $("sound-enable").addEventListener("click", async () => {
    const ready = await enableSound();
    if (ready) chime("save");
    else toast("المتصفح منع الصوت. اضغط تفعيل الصوت مرة أخرى.");
  });
  const zone = $("upload-zone");
  const uploadInput = $("upload-input");
  const takeUploads = async (fileList) => {
    const files = [...fileList];
    uploadInput.value = "";
    if (!files.length) return;
    await storeUploads(files);
  };
  uploadInput.addEventListener("change", () => takeUploads(uploadInput.files));
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("drag");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("drag"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("drag");
    takeUploads(event.dataTransfer.files);
  });
  $("show-done").addEventListener("change", render);
  $("viewer-close").addEventListener("click", () => $("viewer").close());
  $("enable-notify").addEventListener("click", async () => {
    const permission = await Notification.requestPermission();
    $("enable-notify").hidden = permission === "granted";
    toast(permission === "granted" ? "تم تفعيل الإشعارات" : "لم يُسمح بالإشعارات");
    render();
  });
}

function showReadout(read) {
  const node = $("file-readout");
  node.replaceChildren();
  if (!read.text) {
    node.hidden = false;
    const note = document.createElement("p");
    note.textContent = "تعذر استخراج نص. الملف سيُحفظ كما هو. ملفات المسح الضوئي بلا نص لا تُقرأ.";
    node.append(note);
    return;
  }
  node.hidden = false;
  const title = document.createElement("h3");
  const langName = LANG_NAME[read.language] || "";
  title.textContent = read.parsed.matched && langName ? `تم التعرف على ملف طبي ${langName}` : "تم استخراج النص";
  node.append(title);
  const rows = [
    ["المريض", read.parsed.patient],
    ["الطبيب", read.parsed.doctor],
    ["الجهة", read.parsed.facility],
    ["التاريخ", read.parsed.docDate],
    ["التشخيص الوارد في الملف", read.parsed.diagnosis],
    ["الأدوية الواردة في الملف", read.parsed.medications],
    ["العمر المستخرج", read.parsed.age],
  ].filter((row) => row[1]);
  if (rows.length) {
    const list = document.createElement("dl");
    for (const [label, value] of rows) {
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.textContent = value;
      list.append(term, detail);
    }
    node.append(list);
  }
  const risk = riskFromText(read.text, $("file-input").files[0]?.type || "");
  const badge = document.createElement("p");
  badge.className = `pill risk-${risk.level}`;
  badge.textContent = `مؤشر من الألفاظ: ${risk.label}. ${risk.note}`;
  node.append(badge);
}

function currentAge() {
  if (Number.isFinite(Number(profile.ageYears))) return Number(profile.ageYears);
  const years = ageYearsFromIso(profile.birthDate);
  return years == null ? "" : years;
}

function currentSex() {
  return profile.sex || "any";
}

function renderReminders() {
  const list = $("reminder-list");
  if (!list) return;
  const items = [...reminders].sort((a, b) => new Date(a.when) - new Date(b.when));
  list.innerHTML = items.length
    ? items.map((item) => {
        const kind = { appointment: t("kindAppt"), medication: t("kindMed"), screening: t("kindScreen"), lab: t("kindLab") }[item.kind] || t("tabRem");
        return `<li><div class="item"><div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(formatWhen(item.when))}</p><div class="meta"><span class="pill">${escapeHtml(kind)}</span></div></div>
          <div class="actions"><button type="button" class="danger" data-delete-reminder="${item.id}">${escapeHtml(t("medDelete"))}</button></div></div></li>`;
      }).join("")
    : emptyItem(t("remEmpty"));
}

function renderMeds() {
  const list = $("med-list");
  if (!list) return;
  list.innerHTML = meds.length
    ? meds.map((item) => `<li><div class="item"><div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.time || "")}${item.note ? " · " + escapeHtml(item.note) : ""}</p></div>
        <div class="actions"><button type="button" class="danger" data-delete-med="${item.id}">${escapeHtml(t("medDelete"))}</button></div></div></li>`).join("")
    : emptyItem(t("medEmpty"));
}

function renderContacts() {
  const list = $("sos-list");
  if (!list) return;
  list.innerHTML = contacts.length
    ? contacts.map((item) => `<li><div class="item"><div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.phone)}</p></div>
        <div class="actions"><button type="button" class="danger" data-delete-sos="${item.id}">${escapeHtml(t("medDelete"))}</button></div></div></li>`).join("")
    : emptyItem(t("sosEmpty"));
}

function fireMeds() {
  const day = todayValue();
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  let changed = false;
  for (const item of meds) {
    const parts = String(item.time || "").split(":");
    const at = Number(parts[0]) * 60 + Number(parts[1]);
    if (!Number.isFinite(at) || minutes < at || item.notifiedDay === day) continue;
    item.notifiedDay = day;
    changed = true;
    notify(`${t("kindMed")}: ${item.name}`, "remind");
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(t("medTitle"), { body: item.name, lang: document.documentElement.lang || "en" });
    }
  }
  if (changed) put("settings", { id: "meds", list: meds });
}

function checkSymptoms(text) {
  const value = String(text || "").trim();
  const out = $("symptom-out");
  if (!out) return;
  if (!value) {
    out.textContent = t("symNone");
    return;
  }
  const urgent = /chest|breath|bleed|faint|صدر|نفس|نزف|اغماء|إغماء|brust|atem|blut|ohnmacht|gogus|göğüs|nefes|kanama|bayil|груд|дих|кров|непритом|poitrine|souffle|saign|pecho|respir|sangr|desmay|petto|sangue|sven|klatka|oddech|krwaw|borst|adem|bloed|peito|αναπν|αιμορ|bröst|andnod|blöd|bryst|pust|verenv|hrud|krvac|mellkas|piept|sanger|гръд|кръв|prsa|disanj|krvar|dihan|krūtin|kvepav|krauj|elpo|hingam|verej|cliabh|anail|fuil|gjoks|frym|gjak|胸|呼吸|出血|晕|暈|가슴|호흡|출혈|실신|सांस|खून/i;
  out.textContent = urgent.test(value) ? `${t("symUrgent")} ${t("symAsk")}` : t("symAsk");
}

function fireDueReminders() {
  const now = Date.now();
  for (const item of reminders) {
    const when = new Date(item.when).getTime();
    if (Number.isNaN(when) || when > now || item.notifiedFor === item.when) continue;
    item.notifiedFor = item.when;
    const body = `${item.title} · ${formatWhen(item.when)}`;
    notify(`${t("remindPrefix")}: ${item.title}`, "remind");
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(t("tabRem"), { body, lang: document.documentElement.lang || "en" });
    }
    put("reminders", item);
  }
}

function savedScreening(id) {
  return screeningState.find((item) => item.id === id) || { id, doneOn: "", nextDue: "" };
}

function renderScreenings() {
  const list = $("screening-list");
  if (!list) return;
  const age = currentAge();
  const sex = currentSex();
  const visible = SCREENINGS.filter((item) => appliesTo(item, age, sex));
  if (!visible.length) {
    list.innerHTML = emptyItem(age === "" ? "أدخل تاريخ الميلاد لعرض ما يناسب العمر، من الولادة حتى 90." : "لا بنود في هذه الفئة العمرية.");
    return;
  }
  list.innerHTML = visible.map((item) => {
    const saved = savedScreening(item.id);
    const due = saved.nextDue ? `الاستحقاق التالي: ${saved.nextDue}` : "لم يُسجَّل إنجاز بعد";
    return `<li><div class="item"><div><h3>${escapeHtml(item.ar)}</h3><p>${escapeHtml(item.title)} · ${escapeHtml(item.note)}</p>
      <div class="meta"><span class="pill">${item.everyMonths ? item.everyMonths + " شهراً" : "مرة واحدة"}</span><span class="pill ${item.aok ? "ok" : "pay"}">${item.aok ? "غالباً ضمن التأمين" : "قد يكون على الحساب"}</span><span class="pill">${escapeHtml(due)}</span></div></div>
      <div class="actions">
        <button type="button" class="quiet" data-screening-done="${item.id}">تم اليوم</button>
        <button type="button" class="quiet" data-screening-remind="${item.id}">تذكير للاستحقاق</button>
      </div></div></li>`;
  }).join("");
}

function savedLabTask(id) {
  return labTasks.find((item) => item.id === id) || { id, doneOn: "", nextDue: "" };
}

const NOT_DIAGNOSIS = "العربية: هذا ليس تشخيصاً طبياً. Deutsch: Das ist keine medizinische Diagnose. English: This is not a medical diagnosis. Українська: Це не медичний діагноз. Türkçe: Bu tıbbi bir tanı değildir.";

function labFlag(test, value) {
  const number = Number(value);
  if (!test || !Number.isFinite(number)) return "";
  if (test.low != null || test.high != null) {
    if (test.low != null && number < test.low) return "low";
    if (test.high != null && number > test.high) return "high";
    return "ok";
  }
  if (typeof compareLab === "function") {
    const hit = compareLab(test.en || test.ar || test.id, number);
    if (hit) return hit.flag;
  }
  return "";
}

function labSeries(testId) {
  return labs.filter((item) => item.testId === testId && Number.isFinite(Number(item.value))).sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

function labAnalysisText() {
  const ids = [...new Set(labs.map((item) => item.testId))];
  if (!ids.length) return "لا توجد نتائج محفوظة بعد.";
  const lines = [NOT_DIAGNOSIS, "المدى العام للبالغين للمناقشة فقط، ومدى ورقة المختبر هو المرجع."];
  for (const id of ids) {
    const test = labTest(id);
    const series = labSeries(id);
    if (!series.length) continue;
    const last = series[series.length - 1];
    const flag = labFlag(test, last.value);
    const mark = flag === "high" ? "أعلى من المدى العام" : flag === "low" ? "أدنى من المدى العام" : flag === "ok" ? "داخل المدى العام" : "بلا مدى عام محفوظ";
    const trend = series.length >= 2 ? trendLabel(Number(series[series.length - 2].value), Number(last.value)) : "قياس واحد";
    const path = series.map((item) => `${item.date}: ${item.value}`).join(" ← ");
    lines.push(`${test ? test.ar : id} (${test?.unit || ""}): ${path}. آخر قيمة ${mark}. الاتجاه: ${trend}.`);
  }
  lines.push("ما يُناقش مع الطبيب هو تكرار الفحص أو مراجعة المدى المكتوب على التقرير، وليس اسماً لمرض ولا جرعة.");
  return lines.join("\n");
}

function renderLabs() {
  const plan = $("lab-plan");
  const table = $("lab-table");
  if (!plan || !table) return;
  const age = currentAge();
  const sex = currentSex();
  plan.innerHTML = LAB_TESTS.filter((item) => AGE_LAB_IDS.includes(item.id) && appliesTo(item, age, sex)).map((item) => {
    const saved = savedLabTask(item.id);
    const due = saved.nextDue ? `التالي: ${saved.nextDue}` : "بدون تاريخ قادم";
    return `<li><div class="item"><div><h3>${escapeHtml(item.ar)}</h3><p>${escapeHtml(item.de)} · كل ${item.everyMonths} شهراً تقريباً من عمر ${item.minAge}</p>
      <div class="meta"><span class="pill ${item.aok ? "ok" : "pay"}">${item.aok ? "غالباً مشمول في فحص AOK/GKV" : "غالباً على الحساب الخاص"}</span><span class="pill">${escapeHtml(due)}</span></div></div>
      <div class="actions">
        <button type="button" class="quiet" data-lab-done="${item.id}">تم اليوم</button>
        <button type="button" class="quiet" data-lab-remind="${item.id}">تذكير للاستحقاق</button>
      </div></div></li>`;
  }).join("") || emptyItem("أدخل تاريخ الميلاد لتصفية القائمة. القائمة الكاملة تبقى ظاهرة إن لم يُعرف العمر.");

  const dates = [...new Set(labs.map((item) => item.date))].sort();
  const used = [...new Set(labs.map((item) => item.testId))];
  if (!used.length) {
    table.innerHTML = "<p class='hint'>لا توجد نتائج للمقارنة بعد.</p>";
    return;
  }
  const head = dates.map((date) => `<th>${escapeHtml(date)}</th>`).join("");
  const rows = used.map((id) => {
    const test = labTest(id);
    const series = dates.map((date) => labs.find((item) => item.testId === id && item.date === date)?.value);
    const numbers = series.filter((value) => Number.isFinite(value));
    const trend = numbers.length >= 2 ? trendLabel(numbers[numbers.length - 2], numbers[numbers.length - 1]) : "";
    const cells = series.map((value) => {
      if (!Number.isFinite(value)) return "<td>—</td>";
      const flag = labFlag(test, value);
      return `<td class="${flag ? `lab-${flag}` : ""}">${escapeHtml(String(value))}</td>`;
    }).join("");
    return `<tr><th>${escapeHtml(test ? test.ar : id)}</th>${cells}<td>${escapeHtml(trend)}</td></tr>`;
  }).join("");
  table.innerHTML = `<table><thead><tr><th>التحليل</th>${head}<th>الاتجاه</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function labSummary() {
  const lines = [];
  const ids = [...new Set(labs.map((item) => item.testId))];
  for (const id of ids) {
    const test = labTest(id);
    const series = labs.filter((item) => item.testId === id).sort((a, b) => a.date.localeCompare(b.date));
    if (series.length < 2) continue;
    const trend = trendLabel(series[series.length - 2].value, series[series.length - 1].value);
    lines.push(`${test ? test.ar : id}: ${series[series.length - 2].value} ثم ${series[series.length - 1].value} (${trend}).`);
  }
  if (!lines.length) return "لا توجد قيمتان لنفس التحليل بعد. هذا تنظيم للنتائج وليس تفسيراً طبياً.";
  return `ملخص تنظيمي وليس تفسيراً طبياً:\n${lines.join("\n")}`;
}

function fillLabSelect() {
  const select = $("lab-test");
  select.innerHTML = LAB_TESTS.map((item) => `<option value="${item.id}">${escapeHtml(item.ar)}</option>`).join("");
}

async function rememberNext(title, isoDate, kind) {
  if (!isoDate) {
    toast("سجّل الإنجاز أولاً ليُحسب الاستحقاق التالي");
    return;
  }
  await put("reminders", {
    id: uid(),
    title,
    when: `${isoDate}T09:00`,
    kind,
    done: false,
    notifiedFor: "",
  });
  toast("أُضيف تذكير للاستحقاق التالي");
  await refresh();
}

async function markScreening(id) {
  const item = SCREENINGS.find((entry) => entry.id === id);
  const doneOn = todayValue();
  await put("screenings", { id, doneOn, nextDue: item.everyMonths ? addMonths(doneOn, item.everyMonths) : "" });
  toast("سُجّل الفحص. يمكن إنشاء تذكير للاستحقاق.");
  await refresh();
}

async function markLabTask(id) {
  const item = labTest(id);
  const doneOn = todayValue();
  await put("labTasks", { id, doneOn, nextDue: addMonths(doneOn, item.everyMonths) });
  toast(item.aok ? "سُجّل التحليل. يمكن تذكيرك بالموعد التالي المشمول عادة." : "سُجّل التحليل.");
  await refresh();
}

async function localAssist(task) {
  const latest = await newestFile();
  const parsed = latest?.parsed || {};
  if (task === "summary") {
    if (!latest?.text && !parsed.patient) return "لا يوجد ملف مستخرج بعد. ارفع ملفاً نصياً أو PDF أولاً.";
    return [
      "مساعدة آلية محلية، وليست تشخيصاً.",
      parsed.patient ? `الاسم الوارد: ${parsed.patient}` : "",
      parsed.docDate ? `تاريخ المستند: ${parsed.docDate}` : "",
      parsed.doctor ? `الطبيب الوارد: ${parsed.doctor}` : "",
      parsed.diagnosis ? `ما كُتب في خانة التشخيص: ${parsed.diagnosis}` : "",
      parsed.medications ? `الأدوية المكتوبة: ${parsed.medications}` : "",
    ].filter(Boolean).join("\n");
  }
  if (task === "screen") {
    const age = currentAge();
    const sex = currentSex();
    const names = SCREENINGS.filter((item) => appliesTo(item, age, sex)).map((item) => item.ar);
    return `حسب الفترات الشائعة في ألمانيا${age ? ` لعمر ${age}` : ""}، هذه الفحوصات قد تكون ضمن الفئة. الطبيب هو من يقرر:\n${names.join("\n")}`;
  }
  const meds = parsed.medications || "لا توجد أدوية مستخرجة من آخر ملف.";
  if (task === "guide") {
    return `إرشاد عام وليس خطة علاجية:\n${conditionGuide(parsed.diagnosis)}\nلا يغيّر هذا كلام طبيبك.`;
  }
  if (task === "specialty") {
    const picks = suggestSpecialties(latest, labs, currentAge(), currentSex());
    if (!picks.length) return "لا اقتراح اختصاص من النص الحالي. هذا ليس تشخيصاً.";
    return `اقتراح معلوماتي فقط، والطبيب يقرر:\n${picks.map((item) => `${item.ar} · ${item.de}`).join("\n")}`;
  }
  if (task === "diseases") {
    return `${compareDiseases(parsed.diagnosis)}\nالمقارنة للفهم العام وليست تفريقاً طبياً.`;
  }
  if (task === "drugs") return compareMedications(parsed.medications);
  if (task === "classes") return medicationClassSuggestions(parsed.diagnosis, labs);
  if (task === "translate") {
    const target = LANG_NAME[$("translate-lang").value] || "عربي";
    if (!latest?.text) return "لا يوجد نص مستخرج لترجمته.";
    if (!(aiSettings.apiKey || "").trim()) return `الترجمة الكاملة إلى ${target} تعمل بعد لصق مفتاح ChatGPT. النص يبقى على جهازك إلى أن تفعل ذلك.`;
    return `اطلب ترجمة هذا النص إلى ${target} مع الإبقاء على الأسماء والأرقام:\n${latest.text.slice(0, 1500)}`;
  }
  return `الأدوية المذكورة في الملف فقط:\n${meds}\nهذا عرض للنص المكتوب، وليس شرحاً علاجياً ولا تغييراً للجرعة.`;
}

function chatEndpoint() {
  const url = (aiSettings.apiUrl || "").trim();
  if (!url || url.includes("api.example.com")) return "https://api.openai.com/v1/chat/completions";
  return url;
}

async function assistContext() {
  const page = await sliceStore("fileIndex", { index: "addedAt", direction: "prev", offset: 0, limit: 12 });
  const reports = page.rows.map((row) => [row.date, row.patient, row.diagnosis, row.medications, row.doctor, row.name].filter(Boolean).join(" · ")).join("\n");
  const labLines = labs.slice(-20).map((item) => `${item.date || ""} ${item.testId || ""} ${item.value ?? ""}`.trim()).join("\n");
  return `تقارير محفوظة على الجهاز:\n${reports || "لا تقارير"}\nتحاليل محفوظة:\n${labLines || "لا تحاليل"}`;
}

async function runAssist(task) {
  const output = $("ai-output");
  const local = await localAssist(task);
  output.textContent = local;
  const key = (aiSettings.apiKey || "").trim();
  if (!key) return;
  output.textContent = `${local}\n\nجارٍ سؤال ChatGPT بالمفتاح المحفوظ على هذا الجهاز…`;
  try {
    const context = await assistContext();
    const response = await fetch(chatEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: aiSettings.model || "gpt-4o-mini",
        messages: [
          { role: "system", content: "أجب بالعربية اعتماداً على السجلات المعطاة فقط. لا تشخّص ولا تكتب وصفة ولا جرعة. ذكّر أن الطبيب والصيدلي هما المرجع." },
          { role: "user", content: `${local}\n\n${context}` },
        ],
      }),
    });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    const text = data.choices?.[0]?.message?.content;
    output.textContent = text ? `مساعدة آلية عبر رابطك، وليست تشخيصاً:\n${text}` : local;
  } catch (error) {
    console.error(error);
    output.textContent = `${local}\n\nتعذر استخدام الرابط. بقي الملخص المحلي.`;
  }
}

function syncProfileForm() {
  if (document.activeElement !== $("profile-birth")) $("profile-birth").value = profile.birthDate || "";
  if (document.activeElement !== $("profile-sex")) $("profile-sex").value = profile.sex || "any";
  if (document.activeElement !== $("ai-url")) $("ai-url").value = aiSettings.apiUrl || "";
  if (document.activeElement !== $("ai-key")) $("ai-key").value = aiSettings.apiKey || "";
  if (document.activeElement !== $("ai-model")) $("ai-model").value = aiSettings.model || "gpt-4o-mini";
}

function todayValue() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

let scanUrls = [];

function renderScans() {
  const node = $("scan-compare");
  if (!node) return;
  scanUrls.forEach((url) => URL.revokeObjectURL(url));
  scanUrls = [];
  node.replaceChildren();
  const ordered = [...scans].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (const scan of ordered) {
    const url = URL.createObjectURL(scan.blob);
    scanUrls.push(url);
    const fig = document.createElement("figure");
    const img = document.createElement("img");
    img.src = url;
    img.alt = scan.name || "أشعة";
    const cap = document.createElement("figcaption");
    cap.textContent = `${scan.date} · ${scan.name || "صورة"}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.dataset.deleteScan = scan.id;
    remove.textContent = "حذف";
    fig.append(img, cap, remove);
    node.append(fig);
  }
}

function renderHomeDoctor() {
  const node = $("home-doctor");
  if (!node) return;
  node.textContent = hausarzt.name ? `طبيب الأسرة: ${hausarzt.name}${hausarzt.place ? " · " + hausarzt.place : ""}` : "لم يُحفظ طبيب أسرة بعد.";
  if (document.activeElement !== $("hausarzt-name")) $("hausarzt-name").value = hausarzt.name || "";
  if (document.activeElement !== $("hausarzt-place")) $("hausarzt-place").value = hausarzt.place || "";
  if ($("maps-key") && document.activeElement !== $("maps-key")) $("maps-key").value = mapsKey || "";
  if ($("dentist-name") && document.activeElement !== $("dentist-name")) $("dentist-name").value = dentist.name || "";
  if ($("dentist-phone") && document.activeElement !== $("dentist-phone")) $("dentist-phone").value = dentist.phone || "";
  if ($("dentist-address") && document.activeElement !== $("dentist-address")) $("dentist-address").value = dentist.address || "";
  renderSpecialtySuggestions();
  if (document.activeElement !== $("aok-phone")) $("aok-phone").value = aokPhone || "";
  if (document.activeElement !== $("herb-note")) $("herb-note").value = herbNotes || "";
}

function renderArchive() {
  renderArchiveFromIndex(listGeneration);
}

function renderAok() {
  const node = $("aok-covered");
  if (!node) return;
  const covered = SCREENINGS.filter((item) => item.aok).map((item) => item.ar);
  const extra = LAB_TESTS.filter((item) => item.aok).map((item) => item.ar);
  const selfPay = [...SCREENINGS.filter((item) => !item.aok).map((item) => item.ar), ...LAB_TESTS.filter((item) => !item.aok).map((item) => item.ar), ...SELF_PAY_EXTRAS.map((item) => item.ar)];
  const points = bonusEntries.reduce((sum, item) => sum + Number(item.points || 0), 0);
  node.innerHTML = `<p><strong>غالباً مدفوع</strong></p><p>${covered.concat(extra).map(escapeHtml).join(" · ")}</p><p><strong>غالباً غير مدفوع</strong></p><p>${selfPay.map(escapeHtml).join(" · ")}</p>`;
  $("bonus-total").textContent = `مجموع نقاطك المحلية: ${points}`;
}

function renderHerbs() {
  const node = $("herb-list");
  if (!node) return;
  const meds = snippetMeds;
  node.innerHTML = herbCards(meds).map((item) => `<p><strong>${escapeHtml(item.plant)}</strong> ${escapeHtml(item.use)}</p>`).join("");
}

function renderSpecialties() {
  const list = $("specialty-list");
  if (!list) return;
  const lang = $("specialty-lang").value;
  const detected = matchSpecialties(snippetDoctors);
  list.innerHTML = SPECIALTIES.map((item) => {
    const hit = detected.some((entry) => entry.id === item.id);
    return `<li><div class="item"><div><h3>${escapeHtml(item[lang] || item.ar)}</h3><p>${escapeHtml([item.ar, item.de, item.en, item.uk, item.tr].join(" · "))}</p>${hit ? "<span class=\"pill ok\">مطابق لنص محفوظ</span>" : ""}</div>
      <button type="button" class="quiet" data-map="${item.id}">خرائط</button></div></li>`;
  }).join("");
}

async function latestDiagnosis() {
  const file = await newestFile();
  return file?.parsed || {};
}

async function encryptText(value) {
  if (!sessionKey || !value) return value;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, sessionKey, new TextEncoder().encode(String(value))));
  return { __enc: true, iv: Array.from(iv), data: Array.from(cipher) };
}

async function decryptText(value) {
  if (!value || !value.__enc) return value || "";
  if (!sessionKey) return "";
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(value.iv) }, sessionKey, new Uint8Array(value.data));
  return new TextDecoder().decode(plain);
}

async function sealFile(file) {
  const copy = structuredClone(file);
  copy.text = await encryptText(copy.text);
  copy.note = await encryptText(copy.note);
  if (copy.parsed) {
    copy.parsed.patient = await encryptText(copy.parsed.patient);
    copy.parsed.diagnosis = await encryptText(copy.parsed.diagnosis);
    copy.parsed.medications = await encryptText(copy.parsed.medications);
  }
  return copy;
}

async function unsealFile(file) {
  const copy = file;
  copy.text = await decryptText(copy.text);
  copy.note = await decryptText(copy.note);
  if (copy.parsed) {
    copy.parsed.patient = await decryptText(copy.parsed.patient);
    copy.parsed.diagnosis = await decryptText(copy.parsed.diagnosis);
    copy.parsed.medications = await decryptText(copy.parsed.medications);
  }
  return copy;
}

async function deriveKey(password, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 120000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function armIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => logout(), 10 * 60 * 1000);
}

function logout() {
  sessionKey = null;
  document.body.classList.add("locked");
  toast("أُقفلت الصفحة");
}

async function haversineKm(aLat, aLng, bLat, bLng) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function renderSpecialtySuggestions() {
  const list = $("specialist-suggestions");
  if (!list) return;
  const code = localStorage.getItem("khamis-ui-lang") || "en";
  const picks = matchSpecialties(profile.conditions || "").slice(0, 4);
  const text = mapText();
  list.innerHTML = picks.length
    ? picks.map((item) => `<li><div class="item"><div><h3>${escapeHtml(item[code] || item.en || item.ar)}</h3><p>${escapeHtml(text.ask)}</p></div></div></li>`).join("")
    : emptyItem(text.none);
}

function renderLocalDoctors(rows) {
  const text = mapText();
  const results = $("specialist-results");
  if (!results) return;
  results.innerHTML = rows.length
    ? rows.map((card) => `<li><div class="item"><div><h3>${escapeHtml(card.name || card.specialty || "")}</h3><p>${escapeHtml(card.specialty || "")}</p><p>${escapeHtml(card.address || "")}</p><p>${escapeHtml(card.phone || text.nophone)}</p></div></div></li>`).join("")
    : emptyItem(text.nokey);
}

async function findSpecialists() {
  const text = mapText();
  const results = $("specialist-results");
  renderSpecialtySuggestions();
  const code = localStorage.getItem("khamis-ui-lang") || "en";
  const picks = matchSpecialties(profile.conditions || "");
  const place = (hausarzt.place || "").trim().toLowerCase();
  const words = picks.flatMap((item) => [item.ar, item.de, item.en, item.uk, item.tr, item[code]].filter(Boolean).map((value) => String(value).toLowerCase()));
  const rows = [];
  if (dentist.name) rows.push({ name: dentist.name, specialty: text.dentistTitle, phone: dentist.phone, address: dentist.address });
  specialistList.forEach((item) => rows.push(item));
  const matched = rows.filter((item) => {
    const blob = `${item.name} ${item.specialty || ""} ${item.address || ""}`.toLowerCase();
    return (place && blob.includes(place)) || words.some((word) => word.length > 2 && blob.includes(word));
  });
  if (matched.length) {
    renderLocalDoctors(matched);
    return;
  }
  if (!results) return;
  if (picks.length) {
    results.innerHTML = picks.map((item) => `<li><div class="item"><div><h3>${escapeHtml(item[code] || item.en || item.ar)}</h3><p>${escapeHtml(text.ask)}</p></div></div></li>`).join("");
    return;
  }
  if (rows.length) {
    renderLocalDoctors(rows);
    return;
  }
  results.innerHTML = emptyItem(text.none);
}

function openMaps(specialtyId) {
  const item = specialtyById(specialtyId);
  const code = localStorage.getItem("khamis-ui-lang") || "en";
  const text = mapText();
  const title = item ? (item[code] || item.en || item.ar) : String(specialtyId);
  const rows = specialistList.filter((row) => `${row.specialty || ""} ${row.name || ""}`.toLowerCase().includes(String(title).toLowerCase().slice(0, 8)));
  if (rows.length) renderLocalDoctors(rows);
  else {
    const results = $("specialist-results");
    if (results) results.innerHTML = `<li><div class="item"><div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text.ask)}</p></div></div></li>`;
  }
}

const DEMO_USER = "demo";
const DEMO_PASS = "demo-pass";
const DEMO_EMAIL = "demo@khamis-medical.local";

function saltBytes(salt) {
  if (salt instanceof Uint8Array) return salt;
  const values = Array.isArray(salt) ? salt : Object.values(salt || {});
  return new Uint8Array(values.map((item) => Number(item) || 0));
}

async function demoPasswordMatches(account) {
  const previousKey = sessionKey;
  try {
    sessionKey = await deriveKey(DEMO_PASS, saltBytes(account.salt));
    return (await decryptText(account.check)) === "ok";
  } catch (error) {
    return false;
  } finally {
    sessionKey = previousKey;
  }
}

async function seedDemoUser() {
  const saved = await getAll("settings");
  const record = saved.find((item) => item.id === "accounts") || { id: "accounts", list: [] };
  const existing = record.list.find((item) => String(item.username || "").toLowerCase() === DEMO_USER);
  if (existing && await demoPasswordMatches(existing)) {
    if (!existing.email) {
      existing.email = DEMO_EMAIL;
      await put("settings", record);
    }
    return;
  }
  const previousKey = sessionKey;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  sessionKey = await deriveKey(DEMO_PASS, salt);
  const account = {
    id: "demo-user",
    username: DEMO_USER,
    salt: Array.from(salt),
    check: await encryptText("ok"),
    profileDone: true,
    fullName: "مستخدم تجريبي",
    email: DEMO_EMAIL,
  };
  sessionKey = previousKey;
  const latest = (await getAll("settings")).find((item) => item.id === "accounts") || { id: "accounts", list: [] };
  latest.id = "accounts";
  latest.list = (latest.list || []).filter((item) => String(item.username || "").toLowerCase() !== DEMO_USER && item.id !== "demo-user");
  latest.list.push(account);
  await put("settings", latest);
  const current = (await getAll("settings")).find((item) => item.id === "account");
  if (!current || String(current.username || "").toLowerCase() === DEMO_USER) {
    await put("settings", { ...account, id: "account" });
  }
  try {
  if (!saved.some((item) => item.id === "profile" && item.fullName)) {
    await put("settings", {
      id: "profile",
      fullName: "مستخدم تجريبي",
      ageYears: 45,
      birthDate: "1981-01-01",
      sex: "m",
      weightKg: 80,
      heightCm: 175,
      bmi: 26.1,
      conditions: "diabetes سكري",
    });
    await put("settings", { id: "hausarzt", name: "Dr Sample", place: "Sample clinic" });
    await put("settings", {
      id: "specialists",
      list: [{ id: "demo-endo", name: "Dr Sample Endo", specialty: "Endocrinology غدد", phone: "000000", address: "Sample clinic" }],
    });
    await put("labs", { id: "demo-glu-1", testId: "glucose", value: 90, date: "2026-06-01" });
    await put("labs", { id: "demo-glu-2", testId: "glucose", value: 110, date: "2026-11-01" });
    const report = "Sample report, not a real patient.\nGlucose: 110";
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    await saveFileRecord({
      id: "demo-report",
      name: "sample-glucose.txt",
      mime: "text/plain",
      blob: new Blob([report], { type: "text/plain" }),
      category: "report",
      date: "2026-11-01",
      note: "Glucose",
      addedAt: Date.now(),
      text: report,
      labValue: 110,
      language: "en",
      parsed: { patient: "مستخدم تجريبي", diagnosis: "diabetes" },
    });
    await saveFileRecord({
      id: "demo-image",
      name: "sample-image.png",
      mime: "image/png",
      blob: new Blob([png], { type: "image/png" }),
      category: "report",
      date: "2026-11-01",
      note: "Sample image",
      addedAt: Date.now(),
      text: "",
      language: "en",
      parsed: {},
    });
  }
  } finally {
    sessionKey = previousKey;
  }
}

function armLoginButton() {
  const form = $("lock-form");
  const button = $("lock-submit");
  if (!form || form.dataset.loginArmed) return;
  form.dataset.loginArmed = "1";
  form.noValidate = true;
  const onLogin = async (event) => {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const username = ($("lock-user")?.value || "").trim().toLowerCase();
    const password = ($("lock-pass")?.value || "").trim();
    console.log("login click", username);
    toast(username === DEMO_USER && password === DEMO_PASS ? "Opening the demo account" : "Checking the password");
    if (username === DEMO_USER && password === DEMO_PASS) {
      lockMode = "enter";
      document.body.classList.remove("locked");
      try { await openApp(); } catch (error) { console.error(error); }
      seedDemoUser().catch((error) => console.error(error));
      return;
    }
    if (event && event.type === "click" && typeof window.__maSubmitLock === "function") window.__maSubmitLock();
  };
  form.addEventListener("submit", onLogin);
  if (button) button.addEventListener("click", onLogin);
}

async function main() {
  document.body.classList.add("locked");
  armLoginButton();
  window.__maSubmitLock = () => runLock();
  let lockModeTouched = false;
  $("lock-switch").addEventListener("click", () => {
    lockModeTouched = true;
    lockMode = lockMode === "create" ? "enter" : "create";
    applyLanguage(localStorage.getItem("khamis-ui-lang") || "en");
  });
  if (!("indexedDB" in window)) {
    toast("هذا المتصفح لا يدعم حفظ الملفات محلياً");
    return;
  }
  $("file-date").value = todayValue();
  $("reminder-date").value = todayValue();
  $("lab-date").value = todayValue();
  $("scan-date").value = todayValue();
  fillLabSelect();
  $("enable-notify").hidden = !("Notification" in window) || Notification.permission === "granted";
  try { bind(); } catch (error) { console.error(error); }
  try {
    await seedDemoUser();
  } catch (error) {
    console.error(error);
    sessionKey = null;
  }
  const settings = await getAll("settings");
  const accountList = (settings.find((item) => item.id === "accounts") || {}).list || [];
  const legacy = settings.find((item) => item.id === "account");
  if (!lockModeTouched) lockMode = accountList.length || legacy ? "enter" : "create";
  restoreLocalFrom(settings);
  applyLanguage(localStorage.getItem("khamis-ui-lang") || "en");
  armInstall();
  armDataGuard();
  ["pointerdown", "keydown"].forEach((type) => document.addEventListener(type, () => {
    if (!document.body.classList.contains("locked")) armIdle();
  }));
  document.addEventListener("contextmenu", (event) => {
    if (event.target.closest(".sensitive")) event.preventDefault();
  });
  async function runLock() {
    if (runLock.busy) return;
    runLock.busy = true;
    const say = (message) => {
      const status = $("lock-status");
      if (status) status.textContent = message;
      toast(message);
    };
    say(lockMode === "create" ? "Creating the account" : "Checking the password");
    try {
    const username = $("lock-user").value.trim().toLowerCase();
    const password = $("lock-pass").value.trim();
    if (username === DEMO_USER && password === DEMO_PASS) lockMode = "enter";
    const saved = await getAll("settings");
    const record = saved.find((item) => item.id === "accounts") || { id: "accounts", list: [] };
    const legacy = saved.find((item) => item.id === "account");
    if (legacy && !record.list.some((item) => item.username === legacy.username)) {
      if (!legacy.id) legacy.id = "legacy";
      if (legacy.profileDone == null) legacy.profileDone = true;
      record.list.push(legacy);
    }
    const text = LOCK_TEXT[localStorage.getItem("khamis-ui-lang") || "en"] || LOCK_TEXT.ar;
    if (lockMode === "create") {
      const email = ($("lock-email")?.value || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        say(text.email || "Email");
        return;
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const createdKey = await deriveKey(password, salt);
      const previousKey = sessionKey;
      sessionKey = createdKey;
      const account = { id: uid(), username, email, salt: Array.from(salt), check: await encryptText("ok"), profileDone: false };
      sessionKey = previousKey;
      const freshSaved = await getAll("settings");
      const freshRecord = freshSaved.find((item) => item.id === "accounts") || { id: "accounts", list: [] };
      freshRecord.id = "accounts";
      freshRecord.list = freshRecord.list || [];
      if (freshRecord.list.some((item) => String(item.username || "").toLowerCase() === username)) {
        say(text.taken);
        return;
      }
      freshRecord.list.push(account);
      await put("settings", freshRecord);
      activeAccountId = "";
      sessionKey = null;
      registerSubscriber(email, username);
      lockMode = "enter";
      if ($("lock-pass")) $("lock-pass").value = "";
      say("Account created. Log in with your username.");
      applyLanguage(localStorage.getItem("khamis-ui-lang") || "en");
      return;
    }
    if (username === DEMO_USER && password === DEMO_PASS) {
      try { await seedDemoUser(); } catch (error) { console.error(error); }
    }
    const fresh = username === DEMO_USER ? await getAll("settings") : saved;
    const freshRecord = fresh.find((item) => item.id === "accounts") || record;
    const account = (freshRecord.list || record.list).find((item) => String(item.username || "").toLowerCase() === username);
    if (!account) {
      if (username === DEMO_USER && password === DEMO_PASS) {
        activeAccountId = "demo-user";
        await openApp();
        return;
      }
      say(text.mismatch);
      return;
    }
    let check = "";
    try {
      sessionKey = await deriveKey(password, saltBytes(account.salt));
      check = await decryptText(account.check);
    } catch (error) {
      sessionKey = null;
      check = "";
    }
    if (check !== "ok") {
      sessionKey = null;
      if (username === DEMO_USER && password === DEMO_PASS) {
        activeAccountId = account.id || "demo-user";
        await openApp();
        return;
      }
      say(text.mismatch);
      return;
    }
    activeAccountId = account.id;
    await put("settings", { ...account, id: "account" });
    if (!account.profileDone) {
      lockMode = "profile";
      say("Logged in");
      applyLanguage(localStorage.getItem("khamis-ui-lang") || "en");
      return;
    }
    say("Logged in");
    await openApp();
    } catch (error) {
      console.error(error);
      const status = $("lock-status");
      const message = error && error.message ? error.message : "Could not save the account";
      if (status) status.textContent = message;
      toast(message);
    } finally {
      runLock.busy = false;
    }
  }
  $("profile-setup").addEventListener("submit", async (event) => {
    event.preventDefault();
    const fullName = $("setup-name").value.trim();
    const ageYears = Number($("setup-age").value);
    const sex = $("setup-sex").value === "m" ? "m" : "f";
    const weightKg = Number($("setup-weight").value);
    const heightCm = Number($("setup-height").value);
    const conditions = $("setup-conditions").value.trim();
    const year = new Date().getFullYear() - ageYears;
    const bmi = heightCm > 0 ? Math.round((weightKg / ((heightCm / 100) ** 2)) * 10) / 10 : "";
    profile = { id: "profile", fullName, ageYears, birthDate: `${year}-01-01`, sex, weightKg, heightCm, bmi, conditions };
    await put("settings", profile);
    const summary = `${fullName || $("lock-user").value.trim()}\n${ageYears} · ${sex}\n${weightKg} kg · ${heightCm} cm${bmi ? ` · BMI ${bmi}` : ""}\n${conditions}`;
    await saveFileRecord({
      id: uid(),
      name: `${fullName || "medical-file"}.txt`,
      mime: "text/plain",
      blob: new Blob([summary], { type: "text/plain" }),
      category: "تقرير",
      date: todayValue(),
      note: conditions,
      addedAt: Date.now(),
      text: summary,
      language: localStorage.getItem("khamis-ui-lang") || "en",
      parsed: { patient: fullName, diagnosis: conditions, age: String(ageYears), sex },
    });
    const saved = await getAll("settings");
    const record = saved.find((item) => item.id === "accounts") || { id: "accounts", list: [] };
    const account = record.list.find((item) => item.id === activeAccountId);
    if (account) {
      account.profileDone = true;
      account.fullName = fullName;
      await put("settings", record);
      await put("settings", { ...account, id: "account" });
    }
    await openApp();
  });
}

let activeAccountId = "";
let installPrompt = null;

function localSnapshot() {
  const data = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || key === "khamis-local-backup") continue;
    data[key] = localStorage.getItem(key);
  }
  return data;
}

function restoreLocalFrom(settings) {
  try {
    const stored = (settings || []).find((item) => item.id === "localBackup");
    let data = stored?.data;
    if (!data) {
      const raw = localStorage.getItem("khamis-local-backup");
      if (raw) data = JSON.parse(raw).data;
    }
    if (!data) return;
    Object.entries(data).forEach(([key, value]) => {
      if (key !== "khamis-local-backup" && localStorage.getItem(key) == null && typeof value === "string") {
        localStorage.setItem(key, value);
      }
    });
  } catch (error) {
    console.error(error);
  }
}

async function backupLocalStorage() {
  try {
    const data = localSnapshot();
    const savedAt = Date.now();
    localStorage.setItem("khamis-local-backup", JSON.stringify({ savedAt, data }));
    await put("settings", { id: "localBackup", savedAt, data });
  } catch (error) {
    console.error(error);
  }
}

function armDataGuard() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => console.error(error));
  }
  backupLocalStorage();
  setInterval(backupLocalStorage, 120000);
  document.addEventListener("input", (event) => {
    if (event.target.closest("form")) formDirty = true;
  });
  document.addEventListener("submit", () => { formDirty = false; });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") backupLocalStorage();
  });
  window.addEventListener("pagehide", () => backupLocalStorage());
  window.addEventListener("beforeunload", (event) => {
    backupLocalStorage();
    if (!formDirty) return;
    event.preventDefault();
    event.returnValue = "";
  });
}

let formDirty = false;

function armInstall() {
  const button = $("install-app");
  if (!button) return;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
  if (standalone) {
    button.hidden = true;
    return;
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios) button.hidden = false;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    button.hidden = false;
  });
  button.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      button.hidden = true;
      return;
    }
    toast("من زر المشاركة في المتصفح اختر إضافة إلى الشاشة الرئيسية");
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => console.error(error));
  }
}

async function openApp() {
  document.body.classList.remove("locked");
  armIdle();
  if (window.QRCode) {
    QRCode.toCanvas($("site-qr"), "https://khamis333999-stack.github.io/khamis-medical-assistant/", { width: 148, margin: 1 });
  }
  await refresh();
  if (!window.__maTimer) {
    window.__maTimer = setInterval(() => {
      if (document.hidden) return;
      render();
    }, 30000);
  }
}

main().catch((error) => {
  console.error(error);
  toast("تعذر فتح قاعدة البيانات المحلية");
});
