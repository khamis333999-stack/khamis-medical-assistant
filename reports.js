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

function rangeLine(hit) {
  const code = localStorage.getItem("khamis-ui-lang") || "en";
  const name = code === "ar" ? hit.ar : hit.en;
  const word = t(hit.flag === "high" ? "rangeHigh" : hit.flag === "low" ? "rangeLow" : "rangeOk");
  return `${name}: ${hit.value} ${hit.unit} — ${word} (${hit.low ?? ""}–${hit.high ?? ""})`;
}

function comparisonLines(text) {
  if (typeof COMPARE_LABS === "undefined" || !text) return [];
  const lines = [];
  for (const test of COMPARE_LABS) {
    for (const alias of [test.en, test.ar, ...test.aliases]) {
      const escaped = String(alias).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = text.match(new RegExp(escaped + "\\s*[:\\-]?\\s*(-?\\d+(?:[.,]\\d+)?)", "i"));
      if (!match) continue;
      const hit = compareLab(test.en, match[1]);
      if (hit) lines.push(rangeLine(hit));
      break;
    }
  }
  return lines;
}

let thumbUrls = [];

async function renderList() {
  thumbUrls.forEach((url) => URL.revokeObjectURL(url));
  thumbUrls = [];
  const rows = (await allReports()).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const list = $("report-list");
  list.replaceChildren();
  if (!rows.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = t("reportsEmpty");
    list.append(empty);
    return;
  }
  const grouped = new Map();
  for (const row of rows) {
    const li = document.createElement("li");
    const item = document.createElement("div");
    item.className = "item";
    const info = document.createElement("div");
    if (row.blob && String(row.mime).startsWith("image/")) {
      const img = document.createElement("img");
      const url = URL.createObjectURL(row.blob);
      thumbUrls.push(url);
      img.src = url;
      img.alt = row.note || row.name;
      img.style.maxHeight = "72px";
      info.append(img);
    }
    const title = document.createElement("h3");
    title.textContent = row.note || row.name;
    const meta = document.createElement("p");
    meta.textContent = row.date;
    info.append(title, meta);
    if (row.labValue != null && typeof compareLab === "function") {
      const hit = compareLab(row.note || row.name, row.labValue);
      if (hit) {
        const flag = document.createElement("p");
        flag.className = hit.flag === "ok" ? "" : `lab-${hit.flag}`;
        flag.textContent = rangeLine(hit);
        info.append(flag);
        const bucket = grouped.get(hit.id) || [];
        bucket.push(Number(row.labValue));
        grouped.set(hit.id, bucket);
      }
    }
    const actions = document.createElement("div");
    actions.className = "actions";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "quiet";
    open.dataset.open = row.id;
    open.textContent = t("reportsOpen");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.dataset.delete = row.id;
    remove.textContent = t("reportsDelete");
    actions.append(open, remove);
    item.append(info, actions);
    li.append(item);
    list.append(li);
  }
  grouped.forEach((values, id) => {
    if (values.length < 2 || typeof labTrend !== "function") return;
    const test = COMPARE_LABS.find((item) => item.id === id);
    const trend = labTrend(values.slice().reverse());
    const line = document.createElement("li");
    line.className = "empty";
    const code = localStorage.getItem("khamis-ui-lang") || "en";
    line.textContent = `${code === "ar" ? test.ar : test.en}: ${t(trend === "up" ? "trendUp" : trend === "down" ? "trendDown" : "trendFlat")}`;
    list.append(line);
  });
}

function matrixRows(matrix) {
  if (!matrix.length) return [];
  const head = matrix[0].map((cell) => String(cell || "").trim().toLowerCase());
  const at = (names) => head.findIndex((cell) => names.includes(cell));
  const nameI = at(["name", "title", "test", "التحليل", "الاسم", "العنوان"]);
  const dateI = at(["date", "التاريخ"]);
  const valueI = at(["value", "result", "القيمة", "النتيجة"]);
  const today = new Date().toISOString().slice(0, 10);
  const body = nameI >= 0 || valueI >= 0 ? matrix.slice(1) : matrix;
  return body.map((row) => {
    const cells = (row || []).map((cell) => String(cell ?? "").trim());
    if (!cells.some(Boolean)) return null;
    if (nameI >= 0 || valueI >= 0) {
      return { title: cells[nameI] || cells[0] || "Report", date: cells[dateI] || today, value: cells[valueI] || "" };
    }
    return { title: cells[0] || "Report", date: cells[1] || today, value: cells[2] || "" };
  }).filter(Boolean);
}

async function readMatrix(file) {
  if (/\.csv$/i.test(file.name) || file.type.includes("csv")) {
    const text = await file.text();
    return text.split(/\r?\n/).filter(Boolean).map((line) => line.split(/[,;\t]/).map((cell) => cell.trim()));
  }
  if (typeof XLSX === "undefined") throw new Error("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });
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
    const raw = /^text\//.test(file.type) || /\.txt$/i.test(file.name) ? await file.text() : "";
    const notes = comparisonLines(raw);
    const record = {
      id: crypto.randomUUID(),
      name: file.name,
      mime: file.type || (/\.png$/i.test(file.name) ? "image/png" : /\.jpe?g$/i.test(file.name) ? "image/jpeg" : "application/octet-stream"),
      blob: file,
      category: "report",
      date: $("report-date").value,
      note: $("report-title").value.trim(),
      addedAt: Date.now(),
      text: notes.length ? `${raw}\n\n${notes.join("\n")}`.trim() : raw,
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
  $("sheet-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = $("sheet-file").files[0];
    if (!file) return;
    let matrix = [];
    try {
      matrix = await readMatrix(file);
    } catch (error) {
      alert(t("reportsBad"));
      return;
    }
    const rows = matrixRows(matrix);
    for (const row of rows) {
      const hit = typeof compareLab === "function" ? compareLab(row.title, row.value) : null;
      const text = hit ? rangeLine(hit) : [row.title, row.value].filter(Boolean).join(": ");
      await putBoth({
        id: crypto.randomUUID(),
        name: `${row.title}.txt`,
        mime: "text/plain",
        blob: new Blob([text], { type: "text/plain" }),
        category: "report",
        date: /^\d{4}-\d{2}-\d{2}/.test(row.date) ? row.date.slice(0, 10) : new Date().toISOString().slice(0, 10),
        note: row.title,
        addedAt: Date.now(),
        text,
        labValue: hit ? hit.value : (Number(String(row.value).replace(",", ".")) || null),
        language: localStorage.getItem("khamis-ui-lang") || "en",
        parsed: {},
      });
    }
    event.target.reset();
    alert(t("reportsImported"));
    await renderList();
  });
  $("report-close").addEventListener("click", () => $("report-view").close());
  await renderList();
}

main();
