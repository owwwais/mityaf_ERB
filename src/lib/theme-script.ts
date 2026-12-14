// يُنفَّذ في <head> قبل الرسم: يطبّق المظهر المختار على هذا الجهاز فلا يومض المظهر الآخر أولاً.
export const THEME_STORAGE_KEY = "mityaf-theme";

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;
