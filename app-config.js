/* =====================================
   APPLICATION RUNTIME CONFIGURATION
   Kept outside the display-layer files.
===================================== */

if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// Local development uses the Node API; deployed Netlify uses its /api rewrite.
window.MINDMAP_API_BASE =
    ["localhost", "127.0.0.1"].includes(window.location.hostname)
        ? "http://localhost:3002"
        : "";
