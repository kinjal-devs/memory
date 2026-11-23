/* =====================================
   APPLICATION RUNTIME CONFIGURATION
   Supports desktop localhost and phone access over the same Wi-Fi.
   Deployed sites use the Netlify /api rewrite.
===================================== */

if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

(() => {
    const host = window.location.hostname;
    const isLocalHost = host === "localhost" || host === "127.0.0.1";
    const isPrivateIPv4 =
        /^(10|192\.168)\./.test(host) ||
        /^172\.(1[6-9]|2[0-9]|3[01])\./.test(host);

    // On a phone, use the computer's LAN hostname/IP for its local API.
    // Public/deployed hosts continue using the Netlify /api redirect.
    window.MINDMAP_API_BASE = (isLocalHost || isPrivateIPv4)
        ? "http://" + host + ":3002"
        : "";
})();
