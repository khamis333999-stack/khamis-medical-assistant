const $ = (id) => document.getElementById(id);
const SUPPS = ["vitd", "b12", "iron", "vitc", "omega", "cal", "mag", "fol"];
const SYMS = ["chest", "breath", "fever", "head", "belly", "joint"];
const TIPS = ["tipA", "tipB", "tipC", "tipD"];

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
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
  render();
}

function render() {
  $("sup-list").innerHTML = SUPPS.map((id) => `<li><div class="item"><div><h3>${escapeHtml(t("s_" + id + "_n"))}</h3><p>${escapeHtml(t("s_" + id + "_h"))}</p><p>${escapeHtml(t("doseLabel"))}: ${escapeHtml(t("s_" + id + "_d"))}</p><p>${escapeHtml(t("cautionLabel"))}: ${escapeHtml(t("s_" + id + "_c"))}</p></div></div></li>`).join("");
  $("sym-list").innerHTML = SYMS.map((id) => `<li><div class="item"><div><h3>${escapeHtml(t("y_" + id + "_n"))}</h3><p>${escapeHtml(t("y_" + id + "_a"))}</p><p>${escapeHtml(t("seekLabel"))}: ${escapeHtml(t("y_" + id + "_s"))}</p></div></div></li>`).join("");
  $("tip-list").innerHTML = TIPS.map((id) => `<li><div class="item"><div><p>${escapeHtml(t(id))}</p></div></div></li>`).join("");
}

function mountLang() {
  const html = LANGS.map(([code, name]) => `<option value="${code}">${name}</option>`).join("");
  document.querySelectorAll("select.lang-select").forEach((sel) => {
    sel.innerHTML = html;
    sel.addEventListener("change", () => {
      localStorage.setItem("khamis-ui-lang", sel.value);
      paint();
    });
  });
}

mountLang();
paint();
