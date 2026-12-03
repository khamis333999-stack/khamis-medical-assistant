(function () {
  const form = document.getElementById("lock-form");
  const button = document.getElementById("lock-submit");
  if (!form || form.dataset.loginBoot) return;
  form.dataset.loginBoot = "1";
  form.noValidate = true;
  const show = (message) => {
    const toast = document.getElementById("toast");
    const status = document.getElementById("lock-status");
    if (status) status.textContent = message;
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
  };
  const go = (event) => {
    if (event) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    const username = (document.getElementById("lock-user").value || "").trim().toLowerCase();
    const password = (document.getElementById("lock-pass").value || "").trim();
    if (username === "demo" && password === "demo-pass") {
      show("Opening the demo account");
      document.body.classList.remove("locked");
      const open = () => {
        if (typeof openApp !== "function") {
          setTimeout(open, 150);
          return;
        }
        openApp().catch((error) => console.error(error));
      };
      open();
      return;
    }
    const creating = document.getElementById("lock-form")?.dataset.mode === "create";
    show(creating ? "Creating the account" : "Checking the password");
    const run = () => {
      if (typeof window.__maSubmitLock === "function") {
        window.__maSubmitLock();
        return;
      }
      setTimeout(run, 100);
    };
    run();
  };
  form.addEventListener("submit", go);
  if (button) button.addEventListener("click", go);
})();
