export const INTRO_STORAGE_KEY = "pf-intro";

/**
 * Inline script (runs before first paint) that decides whether the page load
 * sequence plays. It plays once per visit: not with reduced motion, and not
 * again after a reload in the same tab. When it plays it sets data-intro="play"
 * on <html>, and the start states in globals.css hide the animated items.
 */
export const INTRO_INIT_SCRIPT = `(function(){try{var r=window.matchMedia("(prefers-reduced-motion: reduce)").matches;var s=false;try{s=sessionStorage.getItem("${INTRO_STORAGE_KEY}")==="1"}catch(e){}if(!r&&!s){document.documentElement.setAttribute("data-intro","play")}}catch(e){}})()`;
