var LANGS = [
  ["en", "English"],
  ["ar", "العربية"],
  ["de", "Deutsch"],
  ["uk", "Українська"],
  ["tr", "Türkçe"],
  ["zh-CN", "中文（简体）"],
  ["zh-TW", "中文（繁體）"],
  ["ja", "日本語"],
  ["ko", "한국어"],
  ["ru", "Русский"],
  ["hi", "हिन्दी"],
  ["fr", "Français"],
  ["es", "Español"],
  ["it", "Italiano"],
  ["pl", "Polski"],
  ["nl", "Nederlands"],
  ["pt", "Português"],
  ["el", "Ελληνικά"],
  ["sv", "Svenska"],
  ["nb", "Norsk"],
  ["da", "Dansk"],
  ["fi", "Suomi"],
  ["cs", "Čeština"],
  ["hu", "Magyar"],
  ["ro", "Română"],
  ["bg", "Български"],
  ["hr", "Hrvatski"],
  ["sr", "Српски"],
  ["sl", "Slovenščina"],
  ["sk", "Slovenčina"],
  ["lt", "Lietuvių"],
  ["lv", "Latviešu"],
  ["et", "Eesti"],
  ["ga", "Gaeilge"],
  ["mt", "Malti"],
  ["sq", "Shqip"],
];

var UI = {
  en: {
    lang: "Language", sound: "Enable sound", ai: "AI suggestions", install: "Add to home screen", help: "Help", close: "Close",
    brand: "Khamis Medical Assistant", sub: "Your files and appointments stay on this device", logout: "Log out",
    tabHome: "Home", tabFiles: "Files", tabAppt: "Appointments", tabRem: "Reminders", tabScreen: "Screenings", tabLabs: "Labs",
    tabArchive: "Archive", tabIns: "Insurance", tabHerbs: "Herbs", tabSpec: "Specialties", tabScans: "X-ray compare", tabBill: "Subscription",
    hello: "Welcome", heroTitle: "Your medical files in a calm, safe place", heroBody: "Save reports and appointments on this device and open them whenever you want.",
    uploadTitle: "Upload reports and images", uploadBody: "Drop a PDF, text, JPG, or PNG here, or use the button. Files stay on this device.",
    qr: "Scan the code to open the site on your phone.", statFile: "Medical file", statNext: "Upcoming visit", statSoon: "Within two days",
    titleEnter: "Log in", titleCreate: "Create account", lockHint: "Saved only in this browser. The page locks after ten idle minutes.",
    user: "Username", pass: "Password", enter: "Log in", create: "Create password", switchCreate: "Create account", switchEnter: "I have an account",
    setupTitle: "Your medical details", setupHint: "Enter these after the password. They stay on this device and are used for screenings and the medical file.",
    name: "Full name", age: "Age", sex: "Sex", female: "Female", male: "Male", weight: "Weight (kg)", height: "Height (cm)", conditions: "Conditions", setupSubmit: "Create medical file",
    mismatch: "Username or password does not match", taken: "That username already exists",
    helpTitle: "How to use this app",
    helpIntro: "Follow these steps. The app organizes your files. It does not diagnose and it does not replace a doctor.",
    h1t: "Create an account", h1b: "Choose a username and a password. The password is not saved as readable text. It only unlocks this browser.",
    h2t: "Enter your medical details", h2b: "After the password, add your name, age, sex, weight, height, and conditions. Saving creates your medical file on this device.",
    h3t: "Upload reports and X-rays", h3b: "On Home, drop a PDF, a text file, a JPG, or a PNG. The file stays in this browser.",
    h4t: "Read the screenings", h4b: "Open Screenings. The list follows the age and sex you saved. It is general information, not a medical decision.",
    h5t: "Use reminders", h5b: "Open Reminders, add a title and a date, and allow notifications if you want an alert. A notice also appears inside the page.",
    h6t: "Choose a language", h6b: "Use the language list at the top, or on the login card. English is the first language. Your choice is kept for the next visit.",
    h7t: "Install the app on your phone", h7b: "On Android, choose Add to home screen when the browser offers it. On iPhone, open Share, then Add to Home Screen. The site then opens like an app. The host must use HTTPS.",
    email: "Email", rateTitle: "Rate this app", rateHint: "Choose 1 to 5. Only the rating is sent. Medical files stay on this device.", rateSend: "Send rating",
    tabReports: "Reports", reportsTitle: "Medical reports", reportsHint: "Upload a PDF, an image, or a text file. The original stays on this device.",
    reportsName: "Title", reportsDate: "Date", reportsFile: "Report file", reportsSave: "Save report", reportsEmpty: "No reports yet.",
    reportsOpen: "Open", reportsDelete: "Delete", reportsBad: "Use a PDF, an image, or a text file.",
    reportsImport: "Import spreadsheet", reportsSheet: "CSV or Excel file", reportsImported: "Rows added on this device",
    rangeOk: "Inside the common adult range", rangeLow: "Below the common adult range", rangeHigh: "Above the common adult range",
    trendUp: "Up from the previous value", trendDown: "Down from the previous value", trendFlat: "Same as the previous value", trendOne: "One value so far",
  },
  ar: {
    lang: "اللغة", sound: "تفعيل الصوت", ai: "اقتراحات الذكاء الاصطناعي", install: "أضف إلى الشاشة الرئيسية", help: "مساعدة", close: "إغلاق",
    brand: "خميس الرفيق الطبي", sub: "ملفاتك ومواعيدك تبقى على هذا الجهاز", logout: "خروج",
    tabHome: "الرئيسية", tabFiles: "الملفات", tabAppt: "المواعيد", tabRem: "التذكيرات", tabScreen: "الفحوصات الدورية", tabLabs: "التحاليل",
    tabArchive: "الأرشيف", tabIns: "التأمين", tabHerbs: "نباتات", tabSpec: "الاختصاصات", tabScans: "مقارنة الأشعة", tabBill: "الاشتراك",
    hello: "أهلاً بك", heroTitle: "ملفاتك الطبية في مكان هادئ وآمن", heroBody: "احفظ التقارير والمواعيد على هذا الجهاز، وارجع إليها متى شئت.",
    uploadTitle: "رفع التقارير والأشعة", uploadBody: "اسحب ملف PDF أو نصاً أو صورة JPG أو PNG إلى هنا، أو اضغط الزر. تُحفظ على هذا الجهاز.",
    qr: "امسح الرمز لفتح الموقع على الهاتف.", statFile: "ملف طبي", statNext: "موعد قادم", statSoon: "خلال يومين",
    titleEnter: "دخول", titleCreate: "إنشاء حساب", lockHint: "يُحفظ على هذا المتصفح فقط. بعد الخمول لعشر دقائق تُقفل الصفحة.",
    user: "اسم المستخدم", pass: "كلمة السر", enter: "دخول", create: "إنشاء كلمة سر", switchCreate: "إنشاء حساب", switchEnter: "لدي حساب",
    setupTitle: "بياناتك الطبية", setupHint: "أدخل بياناتك بعد كلمة السر. تُحفظ على هذا الجهاز وتُستخدم للفحوصات والملف الطبي.",
    name: "الاسم الكامل", age: "العمر", sex: "الجنس", female: "أنثى", male: "ذكر", weight: "الوزن (كغ)", height: "الطول (سم)", conditions: "الأمراض أو الحالات", setupSubmit: "إنشاء الملف الطبي",
    mismatch: "اسم المستخدم أو كلمة السر غير مطابقة", taken: "اسم المستخدم موجود",
    helpTitle: "كيف تستخدم التطبيق",
    helpIntro: "اتبع هذه الخطوات. التطبيق ينظم ملفاتك. لا يقدّم تشخيصاً ولا يغني عن الطبيب.",
    h1t: "إنشاء الحساب", h1b: "اختر اسم مستخدم وكلمة سر. كلمة السر لا تُحفظ كنص مقروء. هي فقط تفتح هذا المتصفح.",
    h2t: "إدخال البيانات الطبية", h2b: "بعد كلمة السر أضف الاسم والعمر والجنس والوزن والطول والحالات. الحفظ ينشئ ملفك الطبي على هذا الجهاز.",
    h3t: "رفع التقارير والأشعة", h3b: "من الرئيسية اسحب PDF أو ملفاً نصياً أو JPG أو PNG. الملف يبقى في هذا المتصفح.",
    h4t: "قراءة الفحوصات", h4b: "افتح الفحوصات الدورية. القائمة تتبع العمر والجنس المحفوظين. هذه معلومات عامة وليست قراراً طبياً.",
    h5t: "استخدام التذكيرات", h5b: "افتح التذكيرات، أضف عنواناً وتاريخاً، واسمح بالإشعارات إذا أردت تنبيهاً. يظهر أيضاً تنبيه داخل الصفحة.",
    h6t: "اختيار اللغة", h6b: "استخدم قائمة اللغة في الأعلى أو في بطاقة الدخول. الإنجليزية هي اللغة الأولى. اختيارك يبقى للزيارة التالية.",
    h7t: "تثبيت التطبيق على الموبايل", h7b: "في أندرويد اختر إضافة إلى الشاشة الرئيسية عندما يعرضها المتصفح. في آيفون افتح المشاركة ثم إضافة إلى الشاشة الرئيسية. يفتح الموقع بعد ذلك كتطبيق. الاستضافة يجب أن تستخدم HTTPS.",
    email: "البريد الإلكتروني", rateTitle: "قيّم التطبيق", rateHint: "اختر من 1 إلى 5. يُرسل التقييم فقط. الملفات الطبية تبقى على هذا الجهاز.", rateSend: "إرسال التقييم",
    tabReports: "التقارير", reportsTitle: "التقارير الطبية", reportsHint: "ارفع ملف PDF أو صورة أو نصاً. الأصل يبقى على هذا الجهاز.",
    reportsName: "العنوان", reportsDate: "التاريخ", reportsFile: "ملف التقرير", reportsSave: "حفظ التقرير", reportsEmpty: "لا توجد تقارير بعد.",
    reportsOpen: "فتح", reportsDelete: "حذف", reportsBad: "استخدم PDF أو صورة أو ملفاً نصياً.",
    reportsImport: "استيراد جدول", reportsSheet: "ملف CSV أو Excel", reportsImported: "أُضيفت الصفوف على هذا الجهاز",
    rangeOk: "داخل المدى الشائع للبالغين", rangeLow: "أدنى من المدى الشائع للبالغين", rangeHigh: "أعلى من المدى الشائع للبالغين",
    trendUp: "أعلى من القيمة السابقة", trendDown: "أدنى من القيمة السابقة", trendFlat: "مثل القيمة السابقة", trendOne: "قيمة واحدة حتى الآن",
  },
};

function copyPack(values) {
  const keys = Object.keys(UI.en);
  const pack = {};
  keys.forEach((key, index) => { pack[key] = values[index] || UI.en[key]; });
  return pack;
}

var ROWS = {
  de: ["Sprache","Ton einschalten","KI-Vorschläge","Zum Startbildschirm","Hilfe","Schließen","Khamis Medizinischer Assistent","Dateien und Termine bleiben auf diesem Gerät","Abmelden","Start","Dateien","Termine","Erinnerungen","Vorsorge","Labor","Archiv","Versicherung","Pflanzen","Fachgebiete","Röntgenvergleich","Abo","Willkommen","Ihre medizinischen Dateien an einem ruhigen Ort","Speichern Sie Berichte und Termine auf diesem Gerät.","Berichte und Bilder hochladen","Legen Sie PDF, Text, JPG oder PNG hier ab. Die Datei bleibt auf diesem Gerät.","Code scannen, um die Seite am Telefon zu öffnen.","Datei","Nächster Termin","In zwei Tagen","Anmelden","Konto erstellen","Nur in diesem Browser gespeichert. Nach zehn Minuten ohne Nutzung wird gesperrt.","Benutzername","Passwort","Anmelden","Passwort erstellen","Konto erstellen","Ich habe ein Konto","Ihre Angaben","Nach dem Passwort eingeben. Sie bleiben auf diesem Gerät.","Vollständiger Name","Alter","Geschlecht","Weiblich","Männlich","Gewicht (kg)","Größe (cm)","Erkrankungen","Datei anlegen","Name oder Passwort stimmt nicht","Dieser Name existiert schon","So nutzen Sie die App","Folgen Sie den Schritten. Die App ordnet Dateien. Sie stellt keine Diagnose.","Konto erstellen","Wählen Sie Benutzername und Passwort. Das Passwort wird nicht im Klartext gespeichert.","Medizinische Angaben","Danach Name, Alter, Geschlecht, Gewicht, Größe und Erkrankungen eintragen. Das speichert die Datei.","Berichte und Röntgenbilder","Auf Start eine PDF, Textdatei, JPG oder PNG ablegen. Sie bleibt im Browser.","Vorsorge lesen","Öffnen Sie Vorsorge. Die Liste folgt Alter und Geschlecht. Das ist keine ärztliche Entscheidung.","Erinnerungen","Titel und Datum eintragen und Benachrichtigungen erlauben, wenn Sie einen Alarm wollen.","Sprache wählen","Die Liste oben oder auf der Anmeldekarte nutzen. Englisch ist die erste Sprache.","App auf dem Telefon installieren","Unter Android Zum Startbildschirm wählen. Unter iPhone Teilen, dann Zum Home-Bildschirm. Die Seite braucht HTTPS.","E-Mail","App bewerten","Wählen Sie 1 bis 5. Nur die Bewertung wird gesendet. Medizinische Dateien bleiben auf diesem Gerät.","Bewertung senden"],
  uk: ["Мова","Увімкнути звук","Пропозиції ШІ","На головний екран","Довідка","Закрити","Khamis Медичний асистент","Файли й візити лишаються на цьому пристрої","Вийти","Головна","Файли","Візити","Нагадування","Обстеження","Аналізи","Архів","Страхування","Рослини","Спеціальності","Порівняння знімків","Підписка","Вітаємо","Ваші медичні файли в спокійному місці","Зберігайте звіти й візити на цьому пристрої.","Завантажити звіти й зображення","Перетягніть PDF, текст, JPG або PNG. Файл лишається тут.","Скануйте код, щоб відкрити сайт на телефоні.","Файл","Найближчий візит","Протягом двох днів","Вхід","Створити обліковий запис","Лише в цьому браузері. Після десяти хвилин без дії сторінка замикається.","Ім'я користувача","Пароль","Увійти","Створити пароль","Створити обліковий запис","У мене є обліковий запис","Ваші дані","Введіть після пароля. Вони лишаються на пристрої.","Повне ім'я","Вік","Стать","Жінка","Чоловік","Вага (кг)","Зріст (см)","Стани","Створити файл","Ім'я або пароль не збігаються","Таке ім'я вже є","Як користуватися","Виконайте кроки. Застосунок упорядковує файли і не ставить діагноз.","Створіть обліковий запис","Оберіть ім'я і пароль. Пароль не зберігається відкритим текстом.","Введіть медичні дані","Після пароля додайте ім'я, вік, стать, вагу, зріст і стани.","Завантажте звіти й знімки","На головній перетягніть PDF, текст, JPG або PNG.","Читайте обстеження","Відкрийте Обстеження. Список залежить від віку й статі. Це не лікарське рішення.","Користуйтеся нагадуваннями","Додайте назву й дату та дозвольте сповіщення, якщо потрібен сигнал.","Оберіть мову","Список угорі або на картці входу. Перша мова — англійська.","Встановіть на телефон","На Android оберіть головний екран. На iPhone: Поділитися, потім На початковий екран. Потрібен HTTPS.","Електронна пошта","Оцініть застосунок","Оберіть від 1 до 5. Надсилається лише оцінка. Медичні файли лишаються на пристрої.","Надіслати оцінку"],
  tr: ["Dil","Sesi aç","Yapay zeka önerileri","Ana ekrana ekle","Yardım","Kapat","Khamis Tıbbi Asistan","Dosyalar ve randevular bu cihazda kalır","Çıkış","Ana sayfa","Dosyalar","Randevular","Anımsatıcılar","Taramalar","Tahliller","Arşiv","Sigorta","Bitkiler","Uzmanlıklar","Röntgen karşılaştırma","Abonelik","Hoş geldiniz","Tıbbi dosyalarınız sakin bir yerde","Raporları ve randevuları bu cihazda saklayın.","Rapor ve görüntü yükle","PDF, metin, JPG veya PNG bırakın. Dosya bu cihazda kalır.","Kodu tarayıp siteyi telefonda açın.","Dosya","Yaklaşan randevu","İki gün içinde","Giriş","Hesap oluştur","Yalnızca bu tarayıcıda saklanır. On dakika işlem yoksa kilitlenir.","Kullanıcı adı","Parola","Giriş","Parola oluştur","Hesap oluştur","Hesabım var","Tıbbi bilgileriniz","Paroladan sonra girin. Bu cihazda kalır.","Tam ad","Yaş","Cinsiyet","Kadın","Erkek","Kilo (kg)","Boy (cm)","Durumlar","Tıbbi dosya oluştur","Ad veya parola uyuşmuyor","Bu ad zaten var","Uygulama nasıl kullanılır","Adımları izleyin. Uygulama dosyaları düzenler, tanı koymaz.","Hesap oluşturun","Kullanıcı adı ve parola seçin. Parola okunur metin olarak saklanmaz.","Tıbbi bilgileri girin","Paroladan sonra ad, yaş, cinsiyet, kilo, boy ve durumları ekleyin.","Rapor ve röntgen yükleyin","Ana sayfada PDF, metin, JPG veya PNG bırakın.","Taramaları okuyun","Taramalar bölümünü açın. Liste yaş ve cinsiyete göredir. Tıbbi karar değildir.","Anımsatıcıları kullanın","Başlık ve tarih ekleyin. İsterseniz bildirimlere izin verin.","Dil seçin","Üstteki listeyi veya giriş kartını kullanın. İlk dil İngilizcedir.","Telefonunuza kurun","Android'de ana ekrana ekleyin. iPhone'da Paylaş, sonra Ana Ekrana Ekle. Barındırma HTTPS kullanmalıdır.","E-posta","Uygulamayı puanla","1 ile 5 arasında seçin. Yalnızca puan gönderilir. Tıbbi dosyalar bu cihazda kalır.","Puanı gönder"],
};

["de", "uk", "tr"].forEach((code) => { UI[code] = copyPack(ROWS[code]); });

function t(key) {
  const code = localStorage.getItem("khamis-ui-lang") || "en";
  const pack = UI[code] || UI.en;
  return pack[key] || UI.en[key] || key;
}
