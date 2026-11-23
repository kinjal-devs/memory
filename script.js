/* =====================================
   DISPLAY-ONLY BOOTSTRAP
   This file is limited to presentation setup.
   Application logic lives in app.js.
===================================== */

(() => {
    document.documentElement.classList.add("mindmap-display-enabled");

    const markDisplayReady = () => {
        if (document.body) {
            document.body.classList.add("mindmap-display-ready");
        }
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", markDisplayReady, { once: true });
    } else {
        markDisplayReady();
    }
})();
