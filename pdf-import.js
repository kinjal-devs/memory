/*
 * PDF / Notes Import Module
 * Keeps PDF text extraction, OCR, note summarisation and import UI
 * separate from the core mind-map editor in script.js.
 */
(function () {
    "use strict";

    const MAX_PDF_PAGES = 200;
    const MAX_EXTRACTED_PDF_CHARS = 200000;

    function getElement(id) {
        const element = document.getElementById(id);
        if (!element) throw new Error("Import interface is missing: " + id);
        return element;
    }

    function open() {
        if (typeof window.closeCreateMenu === "function") window.closeCreateMenu();
        getElement("aiImportFocusModal").style.display = "none";
        getElement("aiImportModal").style.display = "flex";
        getElement("aiImportStatus").textContent =
            "Paste study notes or upload a PDF, including scanned pages.";
    }

    function close() {
        getElement("aiImportModal").style.display = "none";
        getElement("aiImportFocusModal").style.display = "none";
    }

    function nextToFocus() {
        const notes = getElement("aiNotesInput").value.trim();
        const fileInput = getElement("aiPdfInput");
        const file = fileInput.files && fileInput.files[0];
        const status = getElement("aiImportStatus");

        if (!notes && !file) {
            status.textContent = "Paste notes or select a PDF first.";
            return;
        }
        if (file && file.type !== "application/pdf") {
            status.textContent = "Please select a PDF file.";
            return;
        }

        getElement("aiImportModal").style.display = "none";
        getElement("aiImportFocusStatus").textContent =
            "Your selected material will be the source for the mind map.";
        getElement("aiImportFocusModal").style.display = "flex";
    }

    function backToUpload() {
        getElement("aiImportFocusModal").style.display = "none";
        getElement("aiImportModal").style.display = "flex";
    }

    function closeSummary() {
        getElement("aiSummaryModal").style.display = "none";
    }

    async function extractTextFromPDF(file, onProgress) {
        const report = typeof onProgress === "function" ? onProgress : function () {};
        if (!window.pdfjsLib) {
            throw new Error("PDF reader could not load. Refresh the page and try again.");
        }

        const buffer = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({
            data: new Uint8Array(buffer)
        }).promise;
        const pageTexts = [];
        if (pdf.numPages > MAX_PDF_PAGES) {
            throw new Error("This PDF has " + pdf.numPages + " pages. The current importer supports up to " + MAX_PDF_PAGES + " pages; split the document into smaller parts so no pages are skipped.");
        }
        const pageCount = pdf.numPages;
        const pagesNeedingOCR = [];
        let currentOCRPage = 0;

        for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
            report("Reading PDF page " + pageNumber + " of " + pageCount + "...");
            const page = await pdf.getPage(pageNumber);
            const content = await page.getTextContent();
            const extracted = content.items.map((item) => item.str || "").join(" ").trim();
            pageTexts.push(extracted);
            if (extracted.length < 30) pagesNeedingOCR.push(pageNumber);
        }

        if (pagesNeedingOCR.length > 0) {
            if (!window.Tesseract) {
                throw new Error("OCR could not load. Check your internet connection, refresh the page, and try again.");
            }

            report("Scanned pages detected. Loading English OCR...");
            let worker;
            try {
                worker = await window.Tesseract.createWorker("eng", 1, {
                    logger(message) {
                        if (message.status === "recognizing text") {
                            const percent = Math.round((message.progress || 0) * 100);
                            report("Reading scanned page " + currentOCRPage + " of " + pageCount + " (" + percent + "%)...");
                        }
                    }
                });

                for (const pageNumber of pagesNeedingOCR) {
                    currentOCRPage = pageNumber;
                    report("Preparing OCR for scanned page " + pageNumber + " of " + pageCount + "...");
                    const page = await pdf.getPage(pageNumber);
                    const viewport = page.getViewport({ scale: 2 });
                    const canvas = document.createElement("canvas");
                    canvas.width = Math.ceil(viewport.width);
                    canvas.height = Math.ceil(viewport.height);
                    const context = canvas.getContext("2d", { willReadFrequently: true });
                    if (!context) throw new Error("Could not prepare a PDF page for OCR.");
                    await page.render({ canvasContext: context, viewport }).promise;
                    const result = await worker.recognize(canvas);
                    pageTexts[pageNumber - 1] = result.data.text || "";
                    canvas.width = 0;
                    canvas.height = 0;
                }
            } finally {
                if (worker) await worker.terminate();
            }
        }

        const extractedText = pageTexts.map((pageText, index) => "[PAGE " + (index + 1) + "]\n" + pageText).join("\n\n");
        if (extractedText.length > MAX_EXTRACTED_PDF_CHARS) {
            throw new Error("This PDF contains more extracted text than the current 200,000-character limit. Split it into smaller sections so the end of your notes is not silently omitted.");
        }
        return extractedText;
    }

    async function createMap() {
        const notes = getElement("aiNotesInput").value.trim();
        const fileInput = getElement("aiPdfInput");
        const file = fileInput.files && fileInput.files[0];
        const status = getElement("aiImportFocusStatus");
        const button = getElement("aiImportGenerateButton");

        if (!notes && !file) {
            status.textContent = "Paste notes or select a PDF first.";
            return;
        }
        if (file && file.type !== "application/pdf") {
            status.textContent = "Please select a PDF file.";
            return;
        }

        button.disabled = true;
        button.textContent = "Processing...";
        try {
            let result;
            let originalSourceText = notes;
            if (file) {
                status.textContent = "Extracting text from your PDF...";
                const extractedText = await extractTextFromPDF(file, (message) => {
                    status.textContent = message;
                });
                originalSourceText = extractedText;
                if (extractedText.trim().length < 50) {
                    throw new Error("We could not read enough text from this PDF. Try a clearer scan or paste the notes directly.");
                }
                status.textContent = "Creating a mind map from the PDF...";
                const preferences = typeof window.getGenerationFocus === "function"
                    ? window.getGenerationFocus("import")
                    : { focus: ["Complete detailed explanation"], customFocus: "" };
                result = await window.mindMapAIRequest("/api/pdf-to-map", {
                    filename: file.name,
                    text: extractedText,
                    ...preferences
                });
            } else {
                status.textContent = "Summarising your notes and organising the topics...";
                const preferences = typeof window.getGenerationFocus === "function"
                    ? window.getGenerationFocus("import")
                    : { focus: ["Complete detailed explanation"], customFocus: "" };
                result = await window.mindMapAIRequest("/api/summarize", { text: notes, ...preferences });
                getElement("aiSummaryContent").textContent =
                    result.summary || "Your notes have been organised into a mind map.";
                getElement("aiSummaryTitle").textContent = result.title || "Notes summary";
                getElement("aiSummaryPoints").textContent =
                    (result.keyPoints || []).map((point) => "• " + point).join("\n");
                getElement("aiSummaryModal").style.display = "flex";
            }

            window.makeMindMapFromAI(result.mindMap, originalSourceText);
            close();
        } catch (error) {
            status.textContent = error.message || "The material could not be imported.";
            console.error("PDF / Notes import:", error);
        } finally {
            button.disabled = false;
            button.textContent = "Create mind map";
        }
    }

    window.PDFNotesImport = { open, close, nextToFocus, backToUpload, createMap, closeSummary, extractTextFromPDF };
})();
