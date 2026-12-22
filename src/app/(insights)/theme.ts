/**
 * Sets the theme before the first paint, so a dark page never flashes white. The key is the one
 * Umami's own pages store their theme under, so the two always agree.
 */
export const themeScript = `try{document.documentElement.dataset.theme=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{}`;
