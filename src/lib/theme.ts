export type ThemePref = "dark" | "light" | "auto";
export const THEME_STORAGE_KEY = "trackflix-theme";
export const DEFAULT_THEME: ThemePref = "auto";

export function normalizeTheme(value: unknown): ThemePref {
  return value === "dark" || value === "light" || value === "auto"
    ? value
    : DEFAULT_THEME;
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): "dark" | "light" {
  return pref === "auto" ? (systemDark ? "dark" : "light") : pref;
}

/** Inline no-flash script: runs before paint on every page (app,
 *  sign-in, admin). Default auto = follow OS. */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_STORAGE_KEY}");if(p!=="dark"&&p!=="light"&&p!=="auto")p="auto";var d=p==="dark"||(p==="auto"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";document.documentElement.dataset.themePref=p;var c=d?"#0b0b0f":"#f4f3ef";document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute("content",c)});}catch(e){document.documentElement.dataset.theme="light";document.documentElement.dataset.themePref="auto";}})();`;

export function applyTheme(pref: ThemePref): void {
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved = resolveTheme(pref, systemDark);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePref = pref;
  const color = resolved === "dark" ? "#0b0b0f" : "#f4f3ef";
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", color));
}
