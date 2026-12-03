const TRIAL_DAYS = 30;
const PROMO_DAYS = {
  FRIEND2MONTHS: 60,
  FAMILY2MONTHS: 60,
  CARE2MONTHS: 60,
};
const PLAN_PRICES = { basic: "9.00", family: "19.00", clinic: "49.00" };
const PLAN_LABELS = { basic: "فردي", family: "عائلي", clinic: "عيادة" };

let billingState = null;
let paypalKey = "";

function billingNode(id) {
  return document.getElementById(id);
}

function safeClientId(value) {
  const id = String(value || "").trim();
  return /^[A-Za-z0-9_-]{20,100}$/.test(id) ? id : "";
}

function safePlanId(value) {
  const id = String(value || "").trim();
  return /^P-[A-Za-z0-9]+$/.test(id) ? id : "";
}

function promoFromUrl() {
  const code = new URLSearchParams(location.search).get("promo");
  if (!code) return "";
  const key = code.trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(PROMO_DAYS, key) ? key : "";
}

function trialLeft(state) {
  const days = Number(state.trialDays) || TRIAL_DAYS;
  const elapsed = Date.now() - Number(state.trialStartedAt || Date.now());
  return days - Math.floor(elapsed / 86400000);
}

async function loadBilling() {
  const settings = await getAll("settings");
  const saved = settings.find((item) => item.id === "billing") || {};
  const incoming = promoFromUrl();
  const next = {
    id: "billing",
    trialStartedAt: saved.trialStartedAt || Date.now(),
    trialDays: saved.trialDays || TRIAL_DAYS,
    promo: saved.promo || "",
    clientId: saved.clientId || "",
    plans: {
      basic: saved.plans?.basic || "",
      family: saved.plans?.family || "",
      clinic: saved.plans?.clinic || "",
    },
    gate: Boolean(saved.gate),
    activePlan: saved.activePlan || "",
  };
  if (incoming && incoming !== saved.promo) {
    next.promo = incoming;
    next.trialDays = PROMO_DAYS[incoming];
    next.trialStartedAt = Date.now();
    toast(`فُعّلت تجربة شهرين بالرمز ${incoming}`);
  }
  if (!saved.trialStartedAt || (incoming && incoming !== saved.promo)) await put("settings", next);
  billingState = next;
  return next;
}

function bannerText(state) {
  const left = trialLeft(state);
  if (left > 0 && state.promo) return `تجربة مجانية لشهرين بالرمز ${state.promo}. تبقّى ${left} يوماً. الملفات والمواعيد تبقى على هذا الجهاز.`;
  if (left > 0) return `الشهر الأول مجاني. تبقّى ${left} يوماً من التجربة. الملفات والمواعيد تبقى على هذا الجهاز.`;
  if (state.activePlan) return `انتهت التجربة. الخطة المسجّلة على هذا الجهاز: ${PLAN_LABELS[state.activePlan] || state.activePlan}. الأقسام كلها ما زالت تعمل.`;
  if (state.gate) return "انتهت التجربة. هذا تنبيه فقط لأن قفل الاشتراك اختياري، وكل الميزات والبيانات المحلية ما زالت تعمل.";
  return "انتهت التجربة المجانية. يمكنك الاشتراك أو التبرع عبر PayPal، والاستخدام المحلي يستمر.";
}

function placeholder(slot, text) {
  slot.replaceChildren();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "placeholder-pay";
  button.textContent = text;
  button.addEventListener("click", () => toast("اربط PayPal من لوحة PayPal ثم الصق Client ID هنا"));
  slot.append(button);
}

function fillSlots(state) {
  for (const name of ["basic", "family", "clinic"]) {
    placeholder(billingNode(`paypal-${name}`), safePlanId(state.plans[name]) ? "جارٍ تجهيز زر PayPal" : "زر الاشتراك ينتظر خطة PayPal");
  }
  for (const amount of [5, 10, 25]) {
    placeholder(billingNode(`paypal-donate-${amount}`), state.clientId ? "جارٍ تجهيز زر التبرع" : `تبرع ${amount} €`);
  }
}

function addSdk(src, namespace) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.billingSdk = "1";
    script.setAttribute("data-namespace", namespace);
    script.onload = () => resolve(window[namespace]);
    script.onerror = () => reject(new Error("paypal"));
    document.head.append(script);
  });
}

async function mountPayPal(state) {
  const clientId = safeClientId(state.clientId);
  const plans = {
    basic: safePlanId(state.plans.basic),
    family: safePlanId(state.plans.family),
    clinic: safePlanId(state.plans.clinic),
  };
  const key = `${clientId}|${plans.basic}|${plans.family}|${plans.clinic}`;
  fillSlots(state);
  if (!clientId || key === paypalKey) return;
  paypalKey = key;
  document.querySelectorAll("script[data-billing-sdk]").forEach((node) => node.remove());
  try {
    const capture = await addSdk(
      `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=EUR&intent=capture&components=buttons`,
      "paypalCapture"
    );
    for (const amount of [5, 10, 25]) {
      const slot = billingNode(`paypal-donate-${amount}`);
      slot.replaceChildren();
      capture.Buttons({
        style: { layout: "horizontal", color: "gold", shape: "rect", label: "donate" },
        createOrder: (_data, actions) => actions.order.create({
          purchase_units: [{
            description: "تبرع لخميس ميديكال أسستنت",
            amount: { currency_code: "EUR", value: amount.toFixed(2) },
          }],
        }),
        onApprove: async (_data, actions) => {
          await actions.order.capture();
          toast("اكتمل التبرع داخل PayPal");
        },
        onError: () => toast("تعذر فتح PayPal"),
      }).render(slot);
    }
    const ready = Object.values(plans).some(Boolean);
    if (!ready) return;
    const subscriptions = await addSdk(
      `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&vault=true&intent=subscription&currency=EUR&components=buttons`,
      "paypalSubs"
    );
    for (const name of ["basic", "family", "clinic"]) {
      const slot = billingNode(`paypal-${name}`);
      if (!plans[name]) continue;
      slot.replaceChildren();
      subscriptions.Buttons({
        style: { layout: "horizontal", color: "gold", shape: "rect", label: "subscribe" },
        createSubscription: (_data, actions) => actions.subscription.create({ plan_id: plans[name] }),
        onApprove: async () => {
          billingState = { ...billingState, activePlan: name, paidAt: Date.now() };
          await put("settings", billingState);
          toast(`تم تسجيل خطة ${PLAN_LABELS[name]} على هذا الجهاز`);
          paintBilling(billingState);
        },
        onError: () => toast("تعذر فتح اشتراك PayPal"),
      }).render(slot);
    }
  } catch (error) {
    console.error(error);
    paypalKey = "";
    toast("تعذر تحميل أزرار PayPal");
  }
}

function paintBilling(state) {
  const text = bannerText(state);
  for (const id of ["trial-banner", "billing-banner"]) {
    const node = billingNode(id);
    node.hidden = false;
    node.textContent = text;
  }
  const client = billingNode("paypal-client");
  const gate = billingNode("billing-gate");
  if (document.activeElement !== client) client.value = state.clientId || "";
  if (document.activeElement !== billingNode("paypal-plan-basic")) billingNode("paypal-plan-basic").value = state.plans.basic || "";
  if (document.activeElement !== billingNode("paypal-plan-family")) billingNode("paypal-plan-family").value = state.plans.family || "";
  if (document.activeElement !== billingNode("paypal-plan-clinic")) billingNode("paypal-plan-clinic").value = state.plans.clinic || "";
  gate.checked = Boolean(state.gate);
  const left = trialLeft(state);
  billingNode("billing-status").textContent = left > 0
    ? `الأسعار بعد التجربة: فردي ${PLAN_PRICES.basic} €، عائلي ${PLAN_PRICES.family} €، عيادة ${PLAN_PRICES.clinic} € شهرياً.`
    : "الأسعار نفسها. لن يُخصم شيء قبل إكمال الدفع في نافذة PayPal.";
}

async function renderBilling() {
  const state = billingState || (await loadBilling());
  paintBilling(state);
  await mountPayPal(state);
}

function bindBilling() {
  billingNode("billing-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const clientId = billingNode("paypal-client").value.trim();
    if (clientId && !safeClientId(clientId)) {
      toast("Client ID غير مطابق لصيغة PayPal");
      return;
    }
    const plans = {
      basic: billingNode("paypal-plan-basic").value.trim(),
      family: billingNode("paypal-plan-family").value.trim(),
      clinic: billingNode("paypal-plan-clinic").value.trim(),
    };
    for (const value of Object.values(plans)) {
      if (value && !safePlanId(value)) {
        toast("معرّف الخطة يبدأ بـ P-");
        return;
      }
    }
    billingState = {
      ...(billingState || { id: "billing", trialStartedAt: Date.now(), activePlan: "" }),
      clientId,
      plans,
      gate: billingNode("billing-gate").checked,
    };
    paypalKey = "";
    await put("settings", billingState);
    toast("حُفظ إعداد PayPal على هذا الجهاز");
    paintBilling(billingState);
    await mountPayPal(billingState);
  });
}

bindBilling();
