const DB_NAME = "medical-assistant";
const DB_VERSION = 1;

const $ = (id) => document.getElementById(id);

let dbPromise;
let files = [];
let appointments = [];
let viewerUrl = "";
let pendingRead = null;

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
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function put(storeName, value) {
  const db = await openDb();
  const tx = db.transaction(storeName, "readwrite");
  tx.objectStore(storeName).put(value);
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
          ${file.german ? `<span class="pill ok">ملف ألماني</span>` : ""}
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
  [files, appointments] = await Promise.all([getAll("files"), getAll("appointments")]);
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
  title.textContent = file.german ? "محتوى مستخرج من ملف ألماني" : "نص مستخرج من الملف";
  block.append(title);
  const rows = [
    ["المريض", file.parsed?.patient],
    ["تاريخ الميلاد", file.parsed?.birthDate],
    ["تاريخ المستند", file.parsed?.docDate],
    ["الطبيب", file.parsed?.doctor],
    ["الجهة", file.parsed?.facility],
    ["التشخيص الوارد في الملف", file.parsed?.diagnosis],
    ["الأدوية الواردة في الملف", file.parsed?.medications],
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
    }
  });

  $("file-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = $("file-input");
    const blob = input.files[0];
    if (!blob) return;
    const read = pendingRead || (await readMedicalFile(blob));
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
      parsed: read.parsed,
    });
    pendingRead = null;
    event.target.reset();
    $("file-date").value = todayValue();
    $("file-readout").hidden = true;
    $("file-readout").replaceChildren();
    toast(read.german ? "حُفظ الملف ونُصّه الألماني على هذا الجهاز" : "حُفظ الملف على هذا الجهاز");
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
    const read = await readMedicalFile(blob);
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

  $("file-search").addEventListener("input", () => render());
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
  title.textContent = read.german ? "تم التعرف على ملف طبي ألماني" : "تم استخراج النص";
  node.append(title);
  const rows = [
    ["المريض", read.parsed.patient],
    ["الطبيب", read.parsed.doctor],
    ["الجهة", read.parsed.facility],
    ["التاريخ", read.parsed.docDate],
    ["التشخيص الوارد في الملف", read.parsed.diagnosis],
    ["الأدوية الواردة في الملف", read.parsed.medications],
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
}

function todayValue() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

async function main() {
  if (!("indexedDB" in window)) {
    toast("هذا المتصفح لا يدعم حفظ الملفات محلياً");
    return;
  }
  $("file-date").value = todayValue();
  $("enable-notify").hidden = !("Notification" in window) || Notification.permission === "granted";
  bind();
  await refresh();
  setInterval(() => render(), 30000);
}

main().catch((error) => {
  console.error(error);
  toast("تعذر فتح قاعدة البيانات المحلية");
});
