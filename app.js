const DB_NAME = "medical-assistant";
const DB_VERSION = 3;
const LANG_PILL = { ar: "ملف عربي", de: "ملف ألماني", uk: "ملف أوكراني", tr: "ملف تركي", en: "ملف إنجليزي" };
const LANG_NAME = { ar: "عربي", de: "ألماني", uk: "أوكراني", tr: "تركي", en: "إنجليزي" };

const $ = (id) => document.getElementById(id);

let dbPromise;
let files = [];
let appointments = [];
let reminders = [];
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
let aokPhone = "";
let scans = [];

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("files")) {
          db.createObjectStore("files", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("appointments")) {
          db.createObjectStore("appointments", { keyPath: "id" });
        }
        for (const name of ["reminders", "screenings", "labs", "labTasks", "settings", "scans"]) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
        }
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

function uid() {
  return crypto.randomUUID();
}

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => node.classList.remove("show"), 2400);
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
    ? `<span class="pill ok">تم</span>`
    : late
      ? `<span class="pill warn">فات الموعد</span>`
      : soon
        ? `<span class="pill warn">قريب</span>`
        : "";
  const actions = withActions
    ? `<div class="actions">
        <button type="button" class="quiet" data-toggle="${appt.id}">${appt.done ? "إرجاع" : "تم"}</button>
        <button type="button" class="danger" data-delete-appt="${appt.id}">حذف</button>
      </div>`
    : "";
  const detail = [appt.doctor, appt.place, appt.note].filter(Boolean).map(escapeHtml).join(" · ");
  return `<li class="${late && !appt.done ? "alert-item" : ""}">
    <div class="item">
      <div>
        <h3>${escapeHtml(appt.title)}</h3>
        <p>${escapeHtml(formatWhen(appt.when))}${detail ? " · " + detail : ""}</p>
        <div class="meta">${status}<span class="pill">تذكير: ${escapeHtml(remindLabel(appt.remind))}</span></div>
      </div>
      ${actions}
    </div>
  </li>`;
}

function remindLabel(minutes) {
  const labels = {
    0: "عند الموعد",
    30: "قبل 30 دقيقة",
    60: "قبل ساعة",
    1440: "قبل يوم",
    2880: "قبل يومين",
    10080: "قبل أسبوع",
  };
  return labels[Number(minutes)] || `قبل ${minutes} دقيقة`;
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

  $("stat-files").textContent = String(files.length);
  $("stat-upcoming").textContent = String(upcoming.length);
  $("stat-soon").textContent = String(soon.length);

  const due = upcoming.filter((appt) => reminderDue(appt));
  $("alert-panel").hidden = due.length === 0;
  $("alert-list").innerHTML = due.map((appt) => appointmentItem(appt, false)).join("");

  $("home-appointments").innerHTML = pending.length
    ? pending.slice(0, 4).map((appt) => appointmentItem(appt, false)).join("")
    : emptyItem("لا توجد مواعيد قادمة.");
  const recentFiles = [...files].sort((a, b) => b.addedAt - a.addedAt).slice(0, 4);
  $("home-files").innerHTML = recentFiles.length
    ? recentFiles.map((file) => fileItem(file, false)).join("")
    : emptyItem("لم يُحفظ أي ملف بعد.");

  const query = $("file-search").value.trim();
  const visibleFiles = files
    .filter((file) => {
      const parsed = file.parsed || {};
      const haystack = `${file.name} ${file.note} ${file.category} ${file.text || ""} ${parsed.patient || ""} ${parsed.doctor || ""} ${parsed.diagnosis || ""} ${parsed.medications || ""}`.toLowerCase();
      return haystack.includes(query.toLowerCase());
    })
    .sort((a, b) => b.addedAt - a.addedAt);
  $("file-list").innerHTML = visibleFiles.length
    ? visibleFiles.map((file) => fileItem(file, true)).join("")
    : emptyItem(query ? "لا توجد نتائج." : "لا توجد ملفات محفوظة.");

  const showDone = $("show-done").checked;
  const visibleAppts = appointments
    .filter((appt) => showDone || !appt.done)
    .sort((a, b) => new Date(a.when) - new Date(b.when));
  $("appt-list").innerHTML = visibleAppts.length
    ? visibleAppts.map((appt) => appointmentItem(appt, true)).join("")
    : emptyItem("لا توجد مواعيد.");

  maybeNotify(due);
  renderReminders();
  renderScreenings();
  renderLabs();
  renderArchive();
  renderAok();
  renderHerbs();
  renderSpecialties();
  renderScans();
  renderHomeDoctor();
  if (typeof renderBilling === "function") renderBilling();
  syncProfileForm();
  fireDueReminders();
}

function reminderDue(appt) {
  const when = new Date(appt.when).getTime();
  const lead = Number(appt.remind || 0) * 60 * 1000;
  return when - lead <= Date.now() && when + 60 * 60 * 1000 >= Date.now();
}

async function maybeNotify(due) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  for (const appt of due) {
    const stamp = `${appt.when}|${appt.remind}`;
    if (appt.notifiedFor === stamp) continue;
    appt.notifiedFor = stamp;
    new Notification(`تذكير: ${appt.title}`, {
      body: `${formatWhen(appt.when)}${appt.place ? " · " + appt.place : ""}`,
      lang: "ar",
    });
    await put("appointments", appt);
  }
}

async function refresh() {
  const [nextFiles, nextAppointments, nextReminders, nextScreenings, nextLabs, nextTasks, nextScans, settings] =
    await Promise.all([
      getAll("files"),
      getAll("appointments"),
      getAll("reminders"),
      getAll("screenings"),
      getAll("labs"),
      getAll("labTasks"),
      getAll("scans"),
      getAll("settings"),
    ]);
  files = nextFiles;
  appointments = nextAppointments;
  reminders = nextReminders;
  screeningState = nextScreenings;
  labs = nextLabs;
  labTasks = nextTasks;
  scans = nextScans;
  profile = { birthDate: "", sex: "any", ...(settings.find((item) => item.id === "profile") || {}) };
  hausarzt = { name: "", place: "", ...(settings.find((item) => item.id === "hausarzt") || {}) };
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
}

function openViewer(file) {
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
  const url = URL.createObjectURL(file.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function bind() {
  document.body.addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-view]");
    if (tab) {
      showView(tab.dataset.view);
      return;
    }
    const openId = event.target.closest("[data-open]")?.dataset.open;
    if (openId) {
      openViewer(files.find((file) => file.id === openId));
      return;
    }
    const downloadId = event.target.closest("[data-download]")?.dataset.download;
    if (downloadId) {
      downloadFile(files.find((file) => file.id === downloadId));
      return;
    }
    const deleteFileId = event.target.closest("[data-delete-file]")?.dataset.deleteFile;
    if (deleteFileId && confirm("حذف هذا الملف من الجهاز؟")) {
      await remove("files", deleteFileId);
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
    await put("files", {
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
    toast(read.parsed?.matched ? "حُفظ الملف والنص المستخرج على هذا الجهاز" : "حُفظ الملف على هذا الجهاز");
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
    toast("حُفظ الموعد");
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
    toast("حُفظ التذكير على هذا الجهاز");
    await refresh();
  });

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
    await put("labs", {
      id: uid(),
      testId: $("lab-test").value,
      value: Number($("lab-value").value),
      date: $("lab-date").value,
    });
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

  $("file-search").addEventListener("input", () => render());
  $("archive-search").addEventListener("input", () => renderArchive());
  $("specialty-lang").addEventListener("change", () => renderSpecialties());
  $("logout").addEventListener("click", logout);
  $("hausarzt-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    hausarzt = { id: "hausarzt", name: $("hausarzt-name").value.trim(), place: $("hausarzt-place").value.trim() };
    await put("settings", hausarzt);
    toast("حُفظ طبيب الأسرة");
    renderHomeDoctor();
  });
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
  $("compare-run").addEventListener("click", () => {
    const left = files.find((file) => file.id === $("compare-a").value);
    const right = files.find((file) => file.id === $("compare-b").value);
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
        const kind = { appointment: "موعد", medication: "دواء", screening: "فحص", lab: "تحليل" }[item.kind] || "تذكير";
        return `<li><div class="item"><div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(formatWhen(item.when))}</p><div class="meta"><span class="pill">${kind}</span></div></div>
          <div class="actions"><button type="button" class="danger" data-delete-reminder="${item.id}">حذف</button></div></div></li>`;
      }).join("")
    : emptyItem("لا توجد تذكيرات.");
}

function fireDueReminders() {
  const now = Date.now();
  for (const item of reminders) {
    const when = new Date(item.when).getTime();
    if (Number.isNaN(when) || when > now || item.notifiedFor === item.when) continue;
    item.notifiedFor = item.when;
    const body = `${item.title} · ${formatWhen(item.when)}`;
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("تذكير طبي", { body, lang: "ar" });
    } else {
      toast(`تذكير: ${item.title}`);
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
    const cells = series.map((value) => `<td>${Number.isFinite(value) ? escapeHtml(String(value)) : "—"}</td>`).join("");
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

function localAssist(task) {
  const latest = [...files].sort((a, b) => b.addedAt - a.addedAt)[0];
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
    if (!aiSettings.apiUrl) return `الترجمة الكاملة إلى ${target} تعمل عند حفظ رابط المساعدة الآلية. النص يبقى على جهازك إلى أن تفعل ذلك.`;
    return `اطلب ترجمة هذا النص إلى ${target} مع الإبقاء على الأسماء والأرقام:\n${latest.text.slice(0, 1500)}`;
  }
  return `الأدوية المذكورة في الملف فقط:\n${meds}\nهذا عرض للنص المكتوب، وليس شرحاً علاجياً ولا تغييراً للجرعة.`;
}

async function runAssist(task) {
  const output = $("ai-output");
  const local = localAssist(task);
  output.textContent = local;
  if (!aiSettings.apiUrl || !aiSettings.apiKey) return;
  output.textContent = `${local}\n\nجارٍ سؤال الواجهة التي أدخلتها…`;
  try {
    const response = await fetch(aiSettings.apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${aiSettings.apiKey}`,
      },
      body: JSON.stringify({
        model: aiSettings.model || "gpt-4o-mini",
        messages: [
          { role: "system", content: "لخّص ملاحظات المستخدم الطبية بالعربية. لا تشخّص ولا تصف علاجاً. ذكّر أن الطبيب هو من يقرر." },
          { role: "user", content: local },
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
  if (document.activeElement !== $("aok-phone")) $("aok-phone").value = aokPhone || "";
  if (document.activeElement !== $("herb-note")) $("herb-note").value = herbNotes || "";
}

function renderArchive() {
  const list = $("archive-list");
  if (!list) return;
  const query = ($("archive-search").value || "").trim().toLowerCase();
  const rows = files.filter((file) => {
    const parsed = file.parsed || {};
    const hay = `${file.name} ${file.note} ${file.text || ""} ${parsed.patient || ""} ${parsed.diagnosis || ""} ${parsed.medications || ""}`.toLowerCase();
    return hay.includes(query);
  });
  list.innerHTML = rows.map((file) => `<li class="sensitive"><div class="item"><div><h3>${escapeHtml(file.name)}</h3><p>${escapeHtml(file.parsed?.diagnosis || file.note || "بدون تشخيص مستخرج")}</p>
    <div class="meta"><span class="pill">${escapeHtml(LANG_PILL[file.language] || "ملف")}</span></div></div>
    <div class="actions"><button type="button" class="quiet" data-open="${file.id}">فتح</button><button type="button" class="danger" data-delete-file="${file.id}">حذف</button></div></div></li>`).join("") || emptyItem("لا تقارير محفوظة.");
  for (const id of ["compare-a", "compare-b"]) {
    const select = $(id);
    const current = select.value;
    select.innerHTML = files.map((file) => `<option value="${file.id}">${escapeHtml(file.name)}</option>`).join("");
    if (current) select.value = current;
  }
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
  const meds = files.map((file) => file.parsed?.medications).filter(Boolean).join(" · ");
  node.innerHTML = herbCards(meds).map((item) => `<p><strong>${escapeHtml(item.plant)}</strong> ${escapeHtml(item.use)}</p>`).join("");
}

function renderSpecialties() {
  const list = $("specialty-list");
  if (!list) return;
  const lang = $("specialty-lang").value;
  const detected = matchSpecialties(files.map((file) => `${file.parsed?.doctor || ""} ${file.text || ""}`).join(" "));
  list.innerHTML = SPECIALTIES.map((item) => {
    const hit = detected.some((entry) => entry.id === item.id);
    return `<li><div class="item"><div><h3>${escapeHtml(item[lang] || item.ar)}</h3><p>${escapeHtml([item.ar, item.de, item.en, item.uk, item.tr].join(" · "))}</p>${hit ? "<span class=\"pill ok\">مطابق لنص محفوظ</span>" : ""}</div>
      <button type="button" class="quiet" data-map="${item.id}">خرائط</button></div></li>`;
  }).join("");
}

function latestDiagnosis() {
  const file = [...files].sort((a, b) => b.addedAt - a.addedAt)[0];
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

async function openMaps(specialtyId) {
  const item = specialtyById(specialtyId);
  const query = item ? item.de : specialtyId;
  const city = $("map-city").value.trim();
  let url = `https://www.google.com/maps/search/${encodeURIComponent(query + (city ? " " + city : ""))}`;
  try {
    const pos = await new Promise((resolve, reject) => {
      if (!navigator.geolocation) reject(new Error("no geo"));
      else navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 8000 });
    });
    url = `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${pos.coords.latitude},${pos.coords.longitude},13z`;
  } catch (error) {
    console.error(error);
  }
  window.open(url, "_blank", "noopener");
}

async function main() {
  if (!("indexedDB" in window)) {
    toast("هذا المتصفح لا يدعم حفظ الملفات محلياً");
    return;
  }
  document.body.classList.add("locked");
  $("file-date").value = todayValue();
  $("reminder-date").value = todayValue();
  $("lab-date").value = todayValue();
  $("scan-date").value = todayValue();
  fillLabSelect();
  $("enable-notify").hidden = !("Notification" in window) || Notification.permission === "granted";
  bind();
  const settings = await getAll("settings");
  const account = settings.find((item) => item.id === "account");
  $("lock-title").textContent = account ? "دخول" : "إنشاء قفل محلي";
  $("lock-submit").textContent = account ? "دخول" : "حفظ والدخول";
  ["pointerdown", "keydown"].forEach((type) => document.addEventListener(type, () => {
    if (!document.body.classList.contains("locked")) armIdle();
  }));
  document.addEventListener("contextmenu", (event) => {
    if (event.target.closest(".sensitive")) event.preventDefault();
  });
  $("lock-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = $("lock-user").value.trim();
    const password = $("lock-pass").value;
    const salt = account ? new Uint8Array(account.salt) : crypto.getRandomValues(new Uint8Array(16));
    sessionKey = await deriveKey(password, salt);
    if (account) {
      const check = await decryptText(account.check);
      if (check !== "ok" || account.username !== username) {
        sessionKey = null;
        toast("اسم المستخدم أو كلمة السر غير مطابقة");
        return;
      }
    } else {
      await put("settings", { id: "account", username, salt: Array.from(salt), check: await encryptText("ok") });
    }
    document.body.classList.remove("locked");
    armIdle();
    if (window.QRCode) {
      QRCode.toCanvas($("site-qr"), "https://khamis333999-stack.github.io/khamis-medical-assistant/", { width: 148, margin: 1 });
    }
    await refresh();
    if (!window.__maTimer) window.__maTimer = setInterval(() => render(), 30000);
  });
}

main().catch((error) => {
  console.error(error);
  toast("تعذر فتح قاعدة البيانات المحلية");
});
