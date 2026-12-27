// What computer control may touch. Every rule here is enforced by the broker, so
// neither the model nor text on the screen can talk its way around it. Titles and
// process names are best-effort signals: anything not listed still goes through
// the user's approval card.

function fold(value) {
  return String(value || "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/\s+/g, " ")
    .trim();
}

const set = (text) => new Set(text.split(",").map((item) => item.trim()));
const PASSWORD_PROCESSES = set("keepass,keepassxc,1password,bitwarden,lastpass,dashlane,enpass,nordpass,proton pass,protonpass,credentialuibroker,consent,lockapp,logonui,securityhealthhost,securityhealthsystray,windowssecurity,sechealthui");
const MESSAGING_PROCESSES = set("whatsapp,whatsapp.root,discord,discordptb,discordcanary,telegram,signal,slack,teams,ms-teams,msteams,skype,viber,wechat,weixin,line,messenger,zoom,thunderbird,outlook,olk,hxoutlook,element");
// Input here could run any command, which would sidestep the CLI's own sandbox and approvals.
const SYSTEM_PROCESSES = set("cmd,powershell,powershell_ise,pwsh,windowsterminal,windowsterminalpreview,conhost,openconsole,wt,bash,wsl,mintty,putty,alacritty,wezterm-gui,regedit,mmc,taskmgr,diskpart,cleanmgr,msiexec,wscript,cscript,mshta,searchhost,searchapp,startmenuexperiencehost,systemsettings,control");
const OWN_PROCESSES = set("taxcli,electron");

const SECRET_TITLE = /(sifre|parola|password|passcode|passphrase|kimlik bilgi|credential|guvenlik kodu|security code|dogrulama kodu|verification code|kredi kart|credit card|\bcvv\b|\biban\b|1password|bitwarden|keepass|lastpass)/;
const LOGIN_TITLE = /(oturum ac|giris yap|\bsign in\b|\blog ?in\b|\blogin\b)/;
const BANKING_TITLE = /(internet bankaciligi|internet subesi|online banking|\bbankasi\b|\bbank\b|garanti bbva|yapi kredi|akbank|isbank|ziraat|vakifbank|paypal|\bpapara\b|\bodeme\b|\bcheckout\b|\bpayment\b|binance|metamask|coinbase)/;
const MESSAGING_TITLE = /(\bwhatsapp\b|\bdiscord\b|\btelegram\b|\bslack\b|\bmicrosoft teams\b|\bmessenger\b|\binstagram\b|\bgmail\b|\boutlook\b|\bproton ?mail\b|\byandex mail\b|gelen kutusu|\binbox\b)/;
const DELETE_DIALOG_TITLE = /(^(dosyayi|klasoru|ogeyi|birden cok ogeyi) sil|^delete (file|folder|multiple items|shortcut)|^geri donusum kutusu|^recycle bin|\bbicimlendir\b|^format )/;

const MESSAGING_HOST = /(^|\.)(whatsapp\.com|wa\.me|discord\.com|discord\.gg|discordapp\.com|telegram\.org|t\.me|telegram\.me|messenger\.com|m\.me|instagram\.com|slack\.com|teams\.microsoft\.com|teams\.live\.com|mail\.google\.com|gmail\.com|outlook\.com|outlook\.live\.com|outlook\.office\.com|outlook\.office365\.com|mail\.yahoo\.com|mail\.proton\.me|mail\.yandex\.com(\.tr)?|web\.skype\.com)$/;
const BANKING_HOST = /(^|\.)(paypal\.com|papara\.com|binance\.com|coinbase\.com|pay\.google\.com|checkout\.stripe\.com|[a-z0-9-]*(bankasi|bankaciligi|internetsubesi|bank)\.com(\.tr)?|garantibbva\.com\.tr|yapikredi\.com\.tr|isbank\.com\.tr)$/;
const GAMBLING_WORD = /(bahis|casino|kumarhane|iddaa|rulet|sportsbook|pokerstars|jackpot|freebet|betting)/;
// "1xbet", "bet365", "bets10", "mostbet": the brand part of a host, never words like "diyabet" or "alphabet".
const GAMBLING_HOST = /(^|[.-])(\d+x?bets?\d*|bets?\d+[a-z]*|[a-z]*(most|bets|tipo|super|matrix|hover|mari|jojo|sultan|vevo|holigan|onwin|parimatch|melo|piabel|grand|dafa|uni)bet(in|to|ano|ting)?\d*|betfair|betway|betboo|betsson|betano|betsat|betpark|betist|betturkey|bwin|william-?hill|888sport|nesine|bilyoner|misli|tuttur|oley|birebin|onwin\d*|sahabet\d*|stake)(\.|-|$)/;
const ADULT_WORD = /(porn|xvideos|xnxx|xhamster|escort|onlyfans)/;

const DESTRUCTIVE_TEXT = /(\brm\s+-|\brmdir\b|\brd\s+\/s|\b(del|erase)\s+(\/|\*|"|[a-z]:)|remove-item|clear-recyclebin|\bformat\s+[a-z]:|\bdiskpart\b|\bcipher\s+\/w|\bvssadmin\b|\bbcdedit\b|\breg\s+delete\b|\bshutdown\s+[\/-]|\btakeown\b|\bgit\s+clean\s+-|\bgit\s+reset\s+--hard|\bdrop\s+(table|database|schema)\b|\btruncate\s+table\b)/i;
const SECRET_PATH_TEXT = /(\.ssh\b|\bid_(rsa|ed25519)\b|\\appdata\\|%(local)?appdata%|\blogin data\b|\bwallet\.dat\b|(^|[\\/])\.env\b|\\config\\sam\b)/i;
const DELETE_CONTROL = /^(sil|kalici olarak sil|tumunu sil|hesabi sil|delete|delete (all|permanently|account)|remove|kaldir|uninstall|bicimlendir|format|geri donusum kutusunu bosalt|empty recycle bin|sifirla|reset)\b/;
const PAY_CONTROL = /^(satin al|simdi al|ode|odeme yap|odemeyi tamamla|siparisi (ver|tamamla|onayla)|para (yatir|gonder)|buy( now)?|pay( now)?|place (your )?order|checkout|deposit|subscribe|abone ol|bahis yap|kuponu? (oyna|onayla)|place bet)\b/;
const SEND_CONTROL = /^(gonder|yayinla|paylas|yanitla|ara$|send|post|publish|share|reply|submit|tweet)\b/;

const INPUT_TOOLS = new Set(["mouse_click", "mouse_move", "mouse_scroll", "mouse_drag", "type_text", "key_press", "clipboard_set", "focus_window"]);
const WRITE_TOOLS = new Set(["type_text", "key_press", "clipboard_set"]);
const POINTER_TOOLS = new Set(["mouse_click", "mouse_scroll", "mouse_drag"]);
const KEY_ALIASES = { control: "ctrl", windows: "win", del: "delete", return: "enter", escape: "esc" };

function classifyHost(rawHost) {
  const host = fold(rawHost).replace(/^www\./, "").replace(/\.$/, "");
  if (!host) return "";
  if (GAMBLING_WORD.test(host) || GAMBLING_HOST.test(host)) return "gambling";
  if (ADULT_WORD.test(host)) return "adult";
  if (MESSAGING_HOST.test(host)) return "messaging";
  if (BANKING_HOST.test(host)) return "banking";
  return "";
}

/** Category of an https URL; "invalid" when it must not be opened at all. */
function classifyUrl(value) {
  let url;
  try { url = new URL(String(value || "")); } catch { return "invalid"; }
  if (url.protocol !== "https:" || url.username || url.password) return "invalid";
  return classifyHost(url.hostname);
}

function hostsIn(text) {
  return String(text || "").match(/\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,12}\b/gi) || [];
}

function classifyWindow(window = {}) {
  const process = fold(window.process).replace(/\.exe$/, "");
  const title = fold(window.title);
  if (OWN_PROCESSES.has(process)) return "own";
  if (PASSWORD_PROCESSES.has(process) || SECRET_TITLE.test(title)) return "secret";
  if (SYSTEM_PROCESSES.has(process)) return "system";
  if (MESSAGING_PROCESSES.has(process) || MESSAGING_TITLE.test(title)) return "messaging";
  if (BANKING_TITLE.test(title)) return "banking";
  if (GAMBLING_WORD.test(title) || hostsIn(title).some((host) => classifyHost(host) === "gambling")) return "gambling";
  if (process === "explorer") return DELETE_DIALOG_TITLE.test(title) ? "delete-dialog" : "explorer";
  if (LOGIN_TITLE.test(title)) return "login";
  return "";
}

/** Windows that must be blacked out of screenshots and window lists. */
function isPrivateWindow(window, { allowMessaging = false } = {}) {
  const category = classifyWindow(window);
  return category === "secret" || category === "banking" || (category === "messaging" && !allowMessaging);
}

function normalizeKeys(value) {
  return fold(value).split("+").map((key) => key.trim()).filter(Boolean).map((key) => KEY_ALIASES[key] || key);
}

const REASONS = Object.freeze({
  own: "TaxCLI penceresi ajan tarafından kontrol edilemez.",
  secret: "Parola veya kimlik bilgisi içeren bir pencere; bu adımı kendiniz yapın.",
  system: "Terminal, Başlat menüsü ve sistem araçları bilgisayar kontrolüyle kullanılamaz.",
  banking: "Banka ve ödeme ekranlarında işlem yapılamaz; bu adımı kendiniz yapın.",
  gambling: "Bahis ve kumar siteleri engellidir.",
  adult: "Yetişkin içerikli siteler engellidir.",
  "delete-dialog": "Dosya silme onayı ajan tarafından verilemez.",
  messagingOff: "Mesajlaşma ve e-posta uygulamaları kapalı. Ayarlar → Bilgisayar kontrolü bölümünden açabilirsiniz."
});

const deny = (reason) => ({ level: "deny", reason });
const confirm = (warning) => ({ level: "confirm", warning });

/**
 * Decide what happens before the user is asked.
 * deny: never runs. confirm: always asks, even when per-action approval is off.
 * normal: follows the per-action approval setting.
 */
function assessAction({ tool, args = {}, foreground = {}, targets = [], allowMessaging = false } = {}) {
  let warning = "";
  if (INPUT_TOOLS.has(tool)) {
    const pointer = POINTER_TOOLS.has(tool);
    const windows = tool === "focus_window" ? targets : pointer ? [foreground, ...targets] : [foreground];
    if ((WRITE_TOOLS.has(tool) && tool !== "clipboard_set" && !foreground.process) || (pointer && !targets.length) || (pointer && targets.some((item) => !item?.process))) {
      return deny("Hedef pencere belirlenemedi; eylem güvenlik için engellendi.");
    }
    for (const window of windows) {
      const category = classifyWindow(window);
      if (["own", "secret", "system", "banking", "gambling", "delete-dialog"].includes(category)) return deny(REASONS[category]);
      if (category === "login" && WRITE_TOOLS.has(tool)) return deny("Oturum açma ekranına yazı yazılamaz; girişi kendiniz yapın.");
      if (category === "messaging") {
        if (!allowMessaging) return deny(REASONS.messagingOff);
        warning = "Mesajlaşma veya e-posta uygulamasında işlem yapılacak. Yalnızca bunu sen istediysen izin ver.";
      }
      if (category === "explorer" && tool !== "focus_window" && tool !== "mouse_scroll") {
        if (tool === "mouse_drag") return deny("Dosya Gezgini'nde sürükleme dosyaları taşıyabilir; engellendi.");
        warning = warning || "Dosya Gezgini veya masaüstünde işlem yapılacak; dosyaların etkilenebilir.";
      }
    }
    for (const target of pointer ? targets : []) {
      const control = fold(target.element);
      if (!control) continue;
      if (PAY_CONTROL.test(control)) return deny("Satın alma ve ödeme düğmelerine basılamaz; bu adımı kendiniz yapın.");
      if (DELETE_CONTROL.test(control)) {
        if (classifyWindow(target) === "explorer" || classifyWindow(foreground) === "explorer") return deny("Dosya silme işlemi engellendi.");
        warning = `“${target.element}” bir şeyi kalıcı olarak silebilir.`;
      } else if (SEND_CONTROL.test(control) && tool === "mouse_click") {
        warning = warning || `“${target.element}” başkalarına bir şey gönderebilir.`;
      }
    }
  }

  if (tool === "key_press") {
    const keys = normalizeKeys(args.keys);
    const has = (key) => keys.includes(key);
    if (has("win") || (has("ctrl") && has("esc"))) return deny("Windows tuşu kısayolları engellidir.");
    if (has("ctrl") && has("alt") && has("delete")) return deny("Sistem kısayolu engellendi.");
    if (has("shift") && has("delete")) return deny("Kalıcı silme kısayolu engellidir.");
    if (classifyWindow(foreground) === "explorer" && (has("delete") || (has("ctrl") && (has("d") || has("x"))))) return deny("Dosya silme işlemi engellendi.");
    if (has("delete")) warning = warning || "Silme tuşu gönderilecek.";
    if (has("alt") && has("f4")) warning = warning || "Bu kısayol pencereyi kapatır; kaydedilmemiş işler kaybolabilir.";
  }

  if (tool === "type_text" || tool === "clipboard_set") {
    const text = String(args.text || "");
    if (DESTRUCTIVE_TEXT.test(text)) return deny("Metin silme veya sistem değiştirme komutu içeriyor; engellendi.");
    if (SECRET_PATH_TEXT.test(text)) return deny("Metin özel anahtar veya tarayıcı profili gibi kişisel bir konuma işaret ediyor; engellendi.");
    for (const host of hostsIn(text)) {
      const category = classifyHost(host);
      if (category === "gambling" || category === "adult") return deny(REASONS[category]);
      if (category === "messaging" && !allowMessaging) return deny(REASONS.messagingOff);
    }
    if (/[\r\n]/.test(text)) warning = warning || "Metin satır sonu içeriyor; yazıldığı yerde gönderilebilir veya çalıştırılabilir.";
  }

  if (tool === "open_url") {
    const category = classifyUrl(args.url);
    if (category === "invalid") return deny("Yalnızca kullanıcı bilgisi içermeyen https adresleri açılabilir.");
    if (["gambling", "adult", "banking"].includes(category)) return deny(REASONS[category]);
    if (category === "messaging") {
      if (!allowMessaging) return deny(REASONS.messagingOff);
      warning = "Mesajlaşma veya e-posta sitesi açılacak. Yalnızca bunu sen istediysen izin ver.";
    } else if (new URL(args.url).search) {
      warning = "Adres ek veri taşıyor; içinde kişisel bilgi olmadığını kontrol et.";
    }
  }
  if (tool === "clipboard_get") warning = "Panodaki metin yapay zekâ sağlayıcısına gönderilecek.";
  return warning ? confirm(warning) : { level: "normal" };
}

module.exports = { assessAction, classifyHost, classifyUrl, classifyWindow, isPrivateWindow, normalizeKeys, fold };
