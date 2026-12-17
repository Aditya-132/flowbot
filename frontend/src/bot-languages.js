// Mirrors LANGUAGES in backend/wording-packs.js. It lives on the client too because
// the builder's top bar offers the picker before any bot has been loaded.
//
// The flag is the country the language is official in — every Indian language shares
// 🇮🇳, so the native name is what actually tells them apart in the list.
export const BOT_LANGUAGES = [
  { code: "en", native: "English", flag: "🇺🇸" },
  { code: "hi", native: "हिन्दी", flag: "🇮🇳" },
  { code: "hinglish", native: "Hinglish", flag: "🇮🇳" },
  { code: "mr", native: "मराठी", flag: "🇮🇳" },
  { code: "gu", native: "ગુજરાતી", flag: "🇮🇳" },
  { code: "bn", native: "বাংলা", flag: "🇮🇳" },
  { code: "pa", native: "ਪੰਜਾਬੀ", flag: "🇮🇳" },
  { code: "ta", native: "தமிழ்", flag: "🇮🇳" },
  { code: "te", native: "తెలుగు", flag: "🇮🇳" },
  { code: "kn", native: "ಕನ್ನಡ", flag: "🇮🇳" },
  { code: "ml", native: "മലയാളം", flag: "🇮🇳" },
];

export const languageName = (code) =>
  (BOT_LANGUAGES.find((lang) => lang.code === code) || BOT_LANGUAGES[0]).native;
