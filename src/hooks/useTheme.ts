/**
 * useTheme — Dark mode toggle hook with localStorage persistence.
 *
 * Manages the `dark` class on <html> for Tailwind dark mode.
 * Claro mientras no se elija otra cosa: no sigue al móvil por su cuenta
 * (a pleno sol la pantalla oscura no se lee). La elección se recuerda.
 */
import { useState, useEffect, useCallback } from 'react';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'harvestpro-theme';

function applyTheme(theme: Theme) {
    document.documentElement.classList.toggle('dark', theme === 'dark');
}

export function useTheme() {
    const [theme, setThemeState] = useState<Theme>(() =>
        // «system» guardado por versiones anteriores cuenta como claro
        localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light'
    );

    const setTheme = useCallback((newTheme: Theme) => {
        setThemeState(newTheme);
        localStorage.setItem(STORAGE_KEY, newTheme);
        applyTheme(newTheme);
    }, []);

    useEffect(() => { applyTheme(theme); }, [theme]);

    const toggleTheme = useCallback(() => {
        setTheme(theme === 'dark' ? 'light' : 'dark');
    }, [theme, setTheme]);

    return { theme, setTheme, toggleTheme, isDark: theme === 'dark' };
}
