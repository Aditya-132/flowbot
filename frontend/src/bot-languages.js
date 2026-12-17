// Mirrors LANGUAGES in backend/wording-packs.js. It lives on the client too because
// the builder's top bar offers the picker before any bot has been loaded.
export const BOT_LANGUAGES = [
  { code: "en", native: "English", flag: "🇺🇸" },
  { code: "es", native: "Español", flag: "🇪🇸" },
  { code: "es-MX", native: "Español (México)", flag: "🇲🇽" },
  { code: "pt-BR", native: "Português (Brasil)", flag: "🇧🇷" },
  { code: "fr", native: "Français", flag: "🇫🇷" },
  { code: "ar", native: "العربية", flag: "🇸🇦" },
  { code: "id", native: "Bahasa Indonesia", flag: "🇮🇩" },
  { code: "zh", native: "中文", flag: "🇨🇳" },
  { code: "ja", native: "日本語", flag: "🇯🇵" },
  { code: "ko", native: "한국어", flag: "🇰🇷" },
];

export const languageName = (code) =>
  (BOT_LANGUAGES.find((lang) => lang.code === code) || BOT_LANGUAGES[0]).native;
