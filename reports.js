const DB_NAME = "medical-assistant";
const DB_VERSION = 4;

const $ = (id) => document.getElementById(id);

function openDb() {
  return new Promise((resolve, reject) => {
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

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function putBoth(file) {
  const db = await openDb();
  const tx = db.transaction(["files", "fileIndex"], "readwrite");
  tx.objectStore("files").put(file);
  tx.objectStore("fileIndex").put({
    id: file.id,
    name: file.name,
    nameLower: String(file.name || "").toLowerCase(),
    category: file.category,
    date: file.date,
    addedAt: file.addedAt,
    language: file.language || "",
    note: file.note || "",
    search: [file.name, file.note, file.date].join(" ").toLowerCase(),
  });
  await txDone(tx);
}

async function allReports() {
  const db = await openDb();
  const rows = await new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readonly");
    const request = tx.objectStore("files").getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
  return rows.filter((row) => row.category === "report");
}

async function removeReport(id) {
  const db = await openDb();
  const tx = db.transaction(["files", "fileIndex"], "readwrite");
  tx.objectStore("files").delete(id);
  tx.objectStore("fileIndex").delete(id);
  await txDone(tx);
}

function allowed(file) {
  return /^image\/|^text\/|pdf/.test(file.type) || /\.(pdf|txt|png|jpe?g|webp|md)$/i.test(file.name || "");
}

function paint() {
  const code = localStorage.getItem("khamis-ui-lang") || "en";
  document.documentElement.lang = code;
  document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
  document.title = t("brand");
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    if (el.childElementCount === 0) el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("select.lang-select").forEach((sel) => { sel.value = code; });
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

async function renderList() {
  const rows = (await allReports()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const list = $("report-list");
  list.innerHTML = rows.length
    ? rows.map((row) => `<li><div class="item"><div><h3>${escapeHtml(row.note || row.name)}</h3><p>${escapeHtml(row.date)}</p></div><div class="actions"><button type="button" class="quiet" data-open="${row.id}">${escapeHtml(t("reportsOpen"))}</button><button type="button" class="danger" data-delete="${row.id}">${escapeHtml(t("reportsDelete"))}</button></div></div></li>`).join("")
    : `<li class="empty">${escapeHtml(t("reportsEmpty"))}</li>`;
}

function mountLang() {
  const html = LANGS.map(([code, name]) => `<option value="${code}">${name}</option>`).join("");
  document.querySelectorAll("select.lang-select").forEach((sel) => {
    sel.innerHTML = html;
    sel.addEventListener("change", () => {
      localStorage.setItem("khamis-ui-lang", sel.value);
      paint();
      renderList();
    });
  });
}

let previewUrl = "";

async function openReport(id) {
  const rows = await allReports();
  const row = rows.find((item) => item.id === id);
  if (!row) return;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(row.blob);
  const body = $("report-view-body");
  body.replaceChildren();
  $("report-view-title").textContent = row.note || row.name;
  if (String(row.mime).startsWith("image/")) {
    const img = document.createElement("img");
    img.src = previewUrl;
    img.alt = row.note || row.name;
    img.style.maxWidth = "100%";
    body.append(img);
  } else if (row.mime === "application/pdf") {
    const frame = document.createElement("iframe");
    frame.src = previewUrl;
    frame.title = row.name;
    frame.style.width = "100%";
    frame.style.minHeight = "70vh";
    frame.style.border = "0";
    body.append(frame);
  } else {
    const pre = document.createElement("pre");
    pre.className = "ai-output";
    pre.textContent = row.text || "";
    body.append(pre);
  }
  $("report-view").showModal();
}

async function main() {
  mountLang();
  paint();
  $("report-date").value = new Date().toISOString().slice(0, 10);
  $("report-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = $("report-file").files[0];
    if (!file || !allowed(file)) {
      alert(t("reportsBad"));
      return;
    }
    const text = /^text\//.test(file.type) || /\.txt$/i.test(file.name) ? await file.text() : "";
    const record = {
      id: crypto.randomUUID(),
      name: file.name,
      mime: file.type || "application/octet-stream",
      blob: file,
      category: "report",
      date: $("report-date").value,
      note: $("report-title").value.trim(),
      addedAt: Date.now(),
      text,
      language: localStorage.getItem("khamis-ui-lang") || "en",
      parsed: {},
    };
    await putBoth(record);
    event.target.reset();
    $("report-date").value = record.date;
    await renderList();
  });
  $("report-list").addEventListener("click", async (event) => {
    const open = event.target.closest("[data-open]");
    const remove = event.target.closest("[data-delete]");
    if (open) await openReport(open.dataset.open);
    if (remove) {
      await removeReport(remove.dataset.delete);
      await renderList();
    }
  });
  $("report-close").addEventListener("click", () => $("report-view").close());
  await renderList();
}

main();
