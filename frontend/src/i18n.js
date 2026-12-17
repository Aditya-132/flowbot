// The site's own language, separate from the wording a bot sends to customers.
//
// The catalogue is keyed by the English string itself, so a screen that has not been
// translated yet keeps working and simply stays English — there are no key names to
// invent and nothing breaks when a string is missing. Wrap text at the render site:
//
//     <button>{t("Open builder")}</button>
//
// Components re-render on a language change by calling useUiLanguage() once at the top.

import { useState, useEffect } from "react";
import { UI_STRINGS } from "./ui-strings.js";

const KEY = "flowbot_ui_lang";
const RTL = new Set(["ar"]);

const read = () => {
  try { return window.localStorage.getItem(KEY) || "en"; } catch { return "en"; }
};

let current = read();
const listeners = new Set();

/** Tell the browser what it is rendering — Arabic needs the page flipped, not just retyped. */
function applyDocument(code) {
  try {
    document.documentElement.lang = code;
    document.documentElement.dir = RTL.has(code) ? "rtl" : "ltr";
  } catch { /* no document during tests */ }
}

export const uiLanguage = () => current;
export const isRtl = (code = current) => RTL.has(code);

export function setUiLanguage(code) {
  current = code || "en";
  try { window.localStorage.setItem(KEY, current); } catch { /* private window */ }
  applyDocument(current);
  for (const listen of listeners) listen(current);
}

/** Translate one English string. Unknown strings pass through unchanged. */
export function t(text, vars) {
  const table = UI_STRINGS[current];
  let out = (table && table[text]) || text;
  if (vars) for (const [name, value] of Object.entries(vars)) out = out.split(`{${name}}`).join(value);
  return out;
}

/** Subscribe a component to language changes. Returns the active code. */
export function useUiLanguage() {
  const [code, setCode] = useState(current);
  useEffect(() => {
    listeners.add(setCode);
    // Re-assert lang/dir after mount: the module-scope call lands before React paints,
    // and anything that rewrites the attribute in between would otherwise win.
    applyDocument(current);
    return () => { listeners.delete(setCode); };
  }, []);
  return code;
}

applyDocument(current);
