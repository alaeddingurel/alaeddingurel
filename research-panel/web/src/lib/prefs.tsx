/** UI preferences (theme + pixel mode), persisted in localStorage. */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Theme = "dark" | "light";
interface Prefs {
  theme: Theme;
  pixel: boolean;
  sidebarCollapsed: boolean;
  setTheme: (t: Theme) => void;
  setPixel: (p: boolean) => void;
  setSidebarCollapsed: (c: boolean) => void;
}

const Ctx = createContext<Prefs | null>(null);

function stored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => stored("rp.theme", "dark"));
  const [pixel, setPixel] = useState<boolean>(() => stored("rp.pixel", false));
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => stored("rp.sidebar", false));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.pixel = pixel ? "on" : "off";
    localStorage.setItem("rp.theme", JSON.stringify(theme));
    localStorage.setItem("rp.pixel", JSON.stringify(pixel));
    localStorage.setItem("rp.sidebar", JSON.stringify(sidebarCollapsed));
  }, [theme, pixel, sidebarCollapsed]);

  return (
    <Ctx.Provider value={{ theme, pixel, sidebarCollapsed, setTheme, setPixel, setSidebarCollapsed }}>
      {children}
    </Ctx.Provider>
  );
}

export function usePrefs() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("PrefsProvider missing");
  return ctx;
}
