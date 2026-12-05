// "Otomatik" approval mode: pick a mode from the task itself.
// Change requests run with edit approval, questions and analysis run read-only,
// anything unclear keeps asking. It never turns approvals off entirely.

// Turkish verbs are matched as stems (düzelt-ir, ekle-yebilir…); English verbs as whole words.
const EDIT_TR = /(^|[^\p{L}])(düzelt|duzelt|ekle|yaz|oluştur|olustur|değiştir|degistir|güncelle|guncelle|kaldır|kaldir|sil|taşı|tasi|uygula|kur|yükle|yukle|geliştir|gelistir|tamamla|bağla|bagla|yap)/iu;
const EDIT_EN = /\b(fix|add|create|write|update|change|remove|delete|rename|move|implement|install|build|refactor|apply|migrate|generate)\b/i;
const READ = /(^|[^\p{L}])(açıkla|acikla|analiz|incele|nedir|neden|niçin|nasıl|nasil|özetle|ozetle|planla|listele|göster|goster|anlat|karşılaştır|karsilastir|değerlendir|degerlendir)|\b(explain|analy[sz]e|review|summari[sz]e|what|why|how|which|describe|compare|list|show|audit|plan)\b/iu;
// Questions that still ask for a change: "düzeltebilir misin?", "can you fix it?".
const POLITE_REQUEST = /\b(can|could|would|will) you\b|\bplease\b|lütfen|lutfen|[\p{L}]+(ebilir|abilir|ebilecek|abilecek)\s*(mi|mı)|[\p{L}]+(r)\s+(mi|mı)s[ıi]n/iu;

function resolveAutoApproval(prompt) {
  const text = String(prompt || "").trim();
  if (!text) return "ask";
  const wantsEdit = EDIT_TR.test(text) || EDIT_EN.test(text);
  const isQuestion = /\?\s*$/.test(text);
  if (isQuestion) return wantsEdit && POLITE_REQUEST.test(text) ? "auto_edit" : "plan";
  if (wantsEdit) return "auto_edit";
  if (READ.test(text)) return "plan";
  return "ask";
}

module.exports = { resolveAutoApproval };
