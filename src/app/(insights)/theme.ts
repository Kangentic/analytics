/** Where the browser keeps the theme its reader chose. Without one, the page follows the device. */
export const THEME_KEY = 'theme';

/** Sets the theme before the first paint, so a dark page never flashes white. */
export const themeScript = `try{var t=localStorage.getItem('${THEME_KEY}');document.documentElement.dataset.theme=t==='dark'||t==='light'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch{}`;
