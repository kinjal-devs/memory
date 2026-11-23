/* =====================================
   HTML ELEMENT REFERENCES
===================================== */

const svg = document.getElementById("canvas");
const map = document.getElementById("map");
const LEVEL_GAP = 220;
const NODE_GAP = 55;
const NODE_WIDTH = 150;
const NODE_HEIGHT = 50;

let offsetX = 0;
let offsetY = 0;
let scale = 1;

/* =====================================
   MIND MAP DATA
===================================== */

let nodes = [
    { id: 1, parent: null, text: "Main Topic", expanded: true },
    { id: 2, parent: 1, text: "Topic 1", expanded: true },
    { id: 3, parent: 1, text: "Topic 2", expanded: true },
    { id: 4, parent: 1, text: "Topic 3", expanded: true },
    { id: 5, parent: 2, text: "Subtopic 1", expanded: true },
    { id: 6, parent: 2, text: "Subtopic 2", expanded: true },
    { id: 7, parent: 3, text: "Subtopic 3", expanded: true },
    { id: 8, parent: 3, text: "Subtopic 4", expanded: true }
];

let nextId = 9;
let selectedNode = null;
let positions = {};

const STORAGE_KEY = "mindMapsLibrary";

let maps = [];

try {
    maps = JSON.parse(
        localStorage.getItem(STORAGE_KEY)
    ) || [];
} catch (error) {
    maps = [];
}

let currentMapId = null;

function saveMaps() {
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(maps)
    );
}

function saveCurrentMap() {
    if (currentMapId === null) return;

    const currentMap = maps.find(
        m => m.id === currentMapId
    );

    if (!currentMap) return;

    currentMap.nodes = JSON.parse(
        JSON.stringify(nodes)
    );

    currentMap.nextId = nextId;

    saveMaps();
}

function renameCurrentMap() {
    const currentMap = maps.find(
        m => m.id === currentMapId
    );

    if (!currentMap) return;

    const newTitle = prompt(
        "Enter a new map name:",
        currentMap.title
    );

    if (!newTitle || !newTitle.trim()) return;

    currentMap.title = newTitle.trim();

    saveMaps();
}

function deleteCurrentMap() {
    if (currentMapId === null) return;

    const confirmDelete = confirm(
        "Are you sure you want to delete this map?"
    );

    if (!confirmDelete) return;

    maps = maps.filter(
        m => m.id !== currentMapId
    );

    saveMaps();

    currentMapId = null;

    if (maps.length > 0) {
        const nextMap = maps[0];

        currentMapId = nextMap.id;
        nodes = JSON.parse(
            JSON.stringify(nextMap.nodes)
        );
        nextId = nextMap.nextId;
    } else {
        nodes = [];
        nextId = 1;
    }

    selectedNode = null;

    renderMap();
    fitToScreen();
}

// Save the currently open map.
function saveMap() {
    if (!currentMapId) return;

    const currentMap = maps.find(m => m.id === currentMapId);

    if (!currentMap) return;

    currentMap.nodes = JSON.parse(JSON.stringify(nodes));
    currentMap.nextId = nextId;

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(maps));
    } catch (error) {
        alert("Could not save your map. Your browser storage may be full.");
        console.error(error);
    }
}

function createMap(topicValue) {
    const topic = topicValue ?? prompt("Enter your main topic:");

    if (!topic || !topic.trim()) return;

    nodes = [{
        id: 1,
        parent: null,
        text: topic.trim(),
        expanded: true
    }];

    nextId = 2;
    selectedNode = null;

    currentMapId = Date.now();

    maps.push({
        id: currentMapId,
        title: topic.trim(),
        nodes: JSON.parse(JSON.stringify(nodes)),
        nextId: nextId
    });

    saveMaps();

    renderMap();
    fitToScreen();
}   

/* =====================================
   DRAW MIND MAP
===================================== */

function renderMap() {

    map.innerHTML = "";
    positions = {};

    const root = nodes.find(n => n.parent === null);

    if (!root) return;

    calculatePositions(root.id, 0, 0);

    // DRAW CONNECTIONS

    nodes.forEach(node => {

        if (node.parent === null || !isVisible(node)) return;

        const parent = nodes.find(n => n.id === node.parent);

        if (!parent) return;

        const p = positions[parent.id];
        const c = positions[node.id];

        if (!p || !c) return;

        const startX = p.x + NODE_WIDTH / 2;
        const startY = p.y;

        const endX = c.x - NODE_WIDTH / 2;
        const endY = c.y;

        const middleX = (startX + endX) / 2;

        const path = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "path"
        );

        path.setAttribute(
            "d",
            `M ${startX} ${startY}
             C ${middleX} ${startY},
               ${middleX} ${endY},
               ${endX} ${endY}`
        );

        path.setAttribute("class", "connection");

        map.appendChild(path);

    });

    // DRAW NODES

    nodes.forEach(node => {

        if (!isVisible(node)) return;

        const pos = positions[node.id];

        if (!pos) return;

        drawNode(node, pos.x, pos.y);

    });

   updateTransform();
   saveCurrentMap();
   
}

/* =====================================
   POSITION CALCULATION
===================================== */

function calculatePositions(id, depth, y) {

    const node = nodes.find(n => n.id === id);

    if (!node) return y;

    const children = nodes.filter(n => n.parent === id);

    if (!node.expanded || children.length === 0) {

        positions[id] = {
            x: depth * LEVEL_GAP,
            y: y
        };

        return y + NODE_GAP;
    }

    children.forEach(child => {

        y = calculatePositions(
            child.id,
            depth + 1,
            y
        );

    });

    const firstChild = positions[children[0].id];

    const lastChild = positions[
        children[children.length - 1].id
    ];

    positions[id] = {
        x: depth * LEVEL_GAP,
        y: (firstChild.y + lastChild.y) / 2
    };

    return y;
}


/* =====================================
   NODE VISIBILITY
===================================== */

function isVisible(node) {

    let parentId = node.parent;

    while (parentId !== null) {

        const parent = nodes.find(n => n.id === parentId);

        if (!parent || !parent.expanded) {
            return false;
        }

        parentId = parent.parent;
    }

    return true;
}



/* =====================================
   DRAW INDIVIDUAL NODE
===================================== */

function drawNode(node, x, y) {

    const group = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "g"
    );

    group.setAttribute(
        "class",
        "node" +
        (node.parent === null ? " root" : "") +
        (selectedNode === node.id ? " selected" : "")
    );

    group.setAttribute(
        "transform",
        `translate(${x - NODE_WIDTH / 2},
        ${y - NODE_HEIGHT / 2})`
    );

    const rect = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "rect"
    );

    rect.setAttribute("width", NODE_WIDTH);
    rect.setAttribute("height", NODE_HEIGHT);

    group.appendChild(rect);

    const text = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "text"
    );

    text.setAttribute("x", 15);
    text.setAttribute("y", 29);

    text.textContent =
        node.text.length > 17
            ? node.text.substring(0, 15) + "..."
            : node.text;

    group.appendChild(text);

    const children = nodes.filter(n => n.parent === node.id);

    if (children.length > 0) {

        const circle = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "circle"
        );

        circle.setAttribute("cx", NODE_WIDTH - 12);
        circle.setAttribute("cy", NODE_HEIGHT / 2);
        circle.setAttribute("r", 9);
        circle.setAttribute("class", "expand-circle");

        group.appendChild(circle);

        const symbol = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "text"
        );

        symbol.setAttribute("x", NODE_WIDTH - 12);
        symbol.setAttribute("y", NODE_HEIGHT / 2 + 1);
        symbol.setAttribute("class", "expand-symbol");

        symbol.textContent = node.expanded ? "−" : "+";

        group.appendChild(symbol);

        circle.addEventListener("click", event => {

    event.stopPropagation();

    selectedNode = node.id;
    node.expanded = !node.expanded;

    renderMap();

});
    }

    // SELECT TOPIC

group.addEventListener("click", event => {

    event.stopPropagation();

    selectedNode = node.id;

    renderMap();

});

    // DOUBLE CLICK TO EDIT

    group.addEventListener("dblclick", event => {

        event.stopPropagation();

        selectedNode = node.id;

        editTopic();

    });

    map.appendChild(group);
}


/* =====================================
   ADD SUBTOPIC
===================================== */

function addSubtopic() {

    if (selectedNode === null) {
        alert("Select a topic first.");
        return;
    }

    const name = prompt("Enter subtopic name:");

    if (!name || !name.trim()) return;

    const parent = nodes.find(n => n.id === selectedNode);

    if (!parent) return;

    parent.expanded = true;

    nodes.push({
        id: nextId++,
        parent: selectedNode,
        text: name.trim(),
        expanded: true
    });

    renderMap();
}


/* =====================================
   EDIT TOPIC
===================================== */

function editTopic() {

    if (selectedNode === null) {
        alert("Select a topic first.");
        return;
    }

    const node = nodes.find(n => n.id === selectedNode);

    if (!node) return;

    const name = prompt("Edit topic name:", node.text);

    if (!name || !name.trim()) return;

    node.text = name.trim();

    renderMap();
}


/* =====================================
   NEW MAP
===================================== */

function newMap() {
    const modal = document.getElementById("createMapModal");
    modal.style.display = "flex";
    modal.setAttribute("aria-hidden", "false");
}

function closeCreateMenu() {
    const modal = document.getElementById("createMapModal");
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
}

function startScratchMap() {
    closeCreateMenu();
    const topic = prompt("What is the main topic of your mind map?");
    if (!topic || !topic.trim()) return;
    createMap(topic.trim());
}



/* =====================================
   ZOOM AND PAN
===================================== */

function updateTransform() {

    map.setAttribute(
        "transform",
        `translate(${offsetX}, ${offsetY}) scale(${scale})`
    );

    document.getElementById("zoomValue").textContent =
        Math.round(scale * 100) + "%";
}


function zoomIn() {

    scale = Math.min(scale + 0.1, 2.5);

    updateTransform();
}


function zoomOut() {

    scale = Math.max(scale - 0.1, 0.4);

    updateTransform();
}


function resetView() {

    scale = 1;

    offsetX = svg.clientWidth / 2;
    offsetY = svg.clientHeight / 2;

    updateTransform();
}

function fitToScreen() {

    const visibleNodes = Object.values(positions);

    if (visibleNodes.length === 0) return;

    const minX = Math.min(
        ...visibleNodes.map(p => p.x - NODE_WIDTH / 2)
    );

    const maxX = Math.max(
        ...visibleNodes.map(p => p.x + NODE_WIDTH / 2)
    );

    const minY = Math.min(
        ...visibleNodes.map(p => p.y - NODE_HEIGHT / 2)
    );

    const maxY = Math.max(
        ...visibleNodes.map(p => p.y + NODE_HEIGHT / 2)
    );

    const mapWidth = maxX - minX;
    const mapHeight = maxY - minY;

    const availableWidth = svg.clientWidth - 60;
    const availableHeight = svg.clientHeight - 140;

    scale = Math.max(
        0.25,
        Math.min(
            availableWidth / mapWidth,
            availableHeight / mapHeight,
            1.5
        )
    );

    offsetX =
        (svg.clientWidth - mapWidth * scale) / 2
        - minX * scale;

    offsetY =
        (svg.clientHeight - mapHeight * scale) / 2
        - minY * scale;

    updateTransform();
}


/* =====================================
   MOUSE + TOUCH DRAG AND PINCH ZOOM
===================================== */

let pointers = new Map();

let dragging = false;
let startX = 0;
let startY = 0;

let pinchStartDistance = 0;
let pinchStartScale = 1;
let pinchStartOffsetX = 0;
let pinchStartOffsetY = 0;
let pinchStartMidX = 0;
let pinchStartMidY = 0;

function getDistance(a, b) {
    return Math.hypot(
        b.x - a.x,
        b.y - a.y
    );
}

function getMidpoint(a, b) {
    return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2
    };
}

svg.addEventListener("pointerdown", event => {

    event.preventDefault();

    pointers.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        onNode: !!event.target.closest(".node")
    });

   if (!event.target.closest(".node")) {
    svg.setPointerCapture(event.pointerId);
}

    if (pointers.size === 2) {

        const points = [...pointers.values()];
        const rect = svg.getBoundingClientRect();

        const midpoint = getMidpoint(
            points[0],
            points[1]
        );

        pinchStartDistance = getDistance(
            points[0],
            points[1]
        );

        pinchStartScale = scale;
        pinchStartOffsetX = offsetX;
        pinchStartOffsetY = offsetY;

        pinchStartMidX = midpoint.x - rect.left;
        pinchStartMidY = midpoint.y - rect.top;

        dragging = false;

    } else if (
        pointers.size === 1 &&
        !event.target.closest(".node")
    ) {

        dragging = true;

        startX = event.clientX - offsetX;
        startY = event.clientY - offsetY;

    }

});

svg.addEventListener("pointermove", event => {

    if (!pointers.has(event.pointerId)) return;

    pointers.set(event.pointerId, {
        ...pointers.get(event.pointerId),
        x: event.clientX,
        y: event.clientY
    });

    if (pointers.size >= 2) {

        const points = [...pointers.values()];
        const rect = svg.getBoundingClientRect();

        const distance = getDistance(
            points[0],
            points[1]
        );

        const midpoint = getMidpoint(
            points[0],
            points[1]
        );

        if (pinchStartDistance === 0) return;

        const newScale = Math.max(
            0.4,
            Math.min(
                2.5,
                pinchStartScale *
                (distance / pinchStartDistance)
            )
        );

        const midX = midpoint.x - rect.left;
        const midY = midpoint.y - rect.top;

        // Keep the zoom centered around the fingers.
        offsetX = midX -
            (pinchStartMidX - pinchStartOffsetX) *
            (newScale / pinchStartScale);

        offsetY = midY -
            (pinchStartMidY - pinchStartOffsetY) *
            (newScale / pinchStartScale);

        scale = newScale;

        updateTransform();

    } else if (dragging) {

        offsetX = event.clientX - startX;
        offsetY = event.clientY - startY;

        updateTransform();

    }

});

function endPointer(event) {

    pointers.delete(event.pointerId);

    if (pointers.size < 2) {
        pinchStartDistance = 0;
    }

    if (pointers.size === 1) {

        const remaining = [...pointers.values()][0];

        dragging = !remaining.onNode;

        if (dragging) {
            startX = remaining.x - offsetX;
            startY = remaining.y - offsetY;
        }

    } else {
        dragging = false;
    }

}

svg.addEventListener("pointerup", endPointer);
svg.addEventListener("pointercancel", endPointer);

/* =====================================
   MOUSE WHEEL ZOOM
===================================== */

svg.addEventListener("wheel", event => {

    event.preventDefault();

    if (event.deltaY < 0) {
        zoomIn();
    } else {
        zoomOut();
    }

}, { passive: false });

/* =====================================
   EXPORT MIND MAP
===================================== */

function exportMap() {

    const clone = svg.cloneNode(true);

    clone.setAttribute(
        "xmlns",
        "http://www.w3.org/2000/svg"
    );

    clone.setAttribute("width", svg.clientWidth);
    clone.setAttribute("height", svg.clientHeight);

    const content = new XMLSerializer()
        .serializeToString(clone);

    const blob = new Blob(
        [content],
        { type: "image/svg+xml" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = "mind-map.svg";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

}


/* =====================================
   INITIALIZE
===================================== */

window.addEventListener("resize", () => {
    updateTransform();
    saveCurrentMap();
});

function initializeMindMap() {
    // A previously saved empty or incomplete map must not hide the starter map.
    const isUsableMap = candidate =>
        candidate &&
        Array.isArray(candidate.nodes) &&
        candidate.nodes.some(node =>
            node &&
            node.parent === null &&
            typeof node.text === "string" &&
            node.text.trim().length > 0
        ) &&
        candidate.nodes.every(node =>
            node &&
            typeof node.id === "number" &&
            typeof node.text === "string"
        );

    const savedMap = Array.isArray(maps)
        ? maps.find(isUsableMap)
        : null;

    if (savedMap) {
        currentMapId = savedMap.id;
        nodes = JSON.parse(JSON.stringify(savedMap.nodes));

        const highestId = nodes.reduce(
            (highest, node) => Math.max(highest, node.id),
            0
        );
        nextId = Number(savedMap.nextId) > highestId
            ? Number(savedMap.nextId)
            : highestId + 1;
    } else {
        // Restore the original starter map without deleting any saved entries.
        nodes = [
            { id: 1, parent: null, text: "Main Topic", expanded: true },
            { id: 2, parent: 1, text: "Topic 1", expanded: true },
            { id: 3, parent: 1, text: "Topic 2", expanded: true },
            { id: 4, parent: 1, text: "Topic 3", expanded: true },
            { id: 5, parent: 2, text: "Subtopic 1", expanded: true },
            { id: 6, parent: 2, text: "Subtopic 2", expanded: true },
            { id: 7, parent: 3, text: "Subtopic 3", expanded: true },
            { id: 8, parent: 3, text: "Subtopic 4", expanded: true }
        ];
        nextId = 9;
        selectedNode = null;
        currentMapId = Date.now();

        maps.push({
            id: currentMapId,
            title: nodes[0].text,
            nodes: JSON.parse(JSON.stringify(nodes)),
            nextId
        });

        saveMaps();
    }

    renderMap();

    requestAnimationFrame(() => {
        fitToScreen();
    });
}
if (document.readyState === "complete") {
    initializeMindMap();
} else {
    window.addEventListener("load", initializeMindMap, {
        once: true
    });
}
async function generateAIMap(topic) {
    try {
        const response = await fetch("http://localhost:3002/api/generate-map", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ topic })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "AI generation failed.");
        }

        return data.mindMap;

    } catch (error) {
        console.error("AI Map Error:", error);
        alert(error.message);
        return null;
    }
}

async function openAIGenerator() {
    closeCreateMenu();
    document.getElementById("aiGeneratorModal").style.display = "flex";

    const status = document.getElementById("aiStatus");
    status.textContent = "Checking AI availability...";

    try {
        const response = await fetch("http://localhost:3002/api/ai-status");
        const data = await response.json();

        status.textContent = data.configured
            ? "AI is ready!"
            : "AI setup is pending. API key not configured.";
    } catch (error) {
        status.textContent = "Could not connect to AI server.";
    }
}

function closeAIGenerator() {
    document.getElementById("aiGeneratorModal").style.display = "none";
}

async function generateMapFromAI() {
    const input = document.getElementById("aiTopicInput");
    const topic = input.value.trim();

    if (!topic) {
        alert("Please enter a topic.");
        return;
    }

    const generateButton = document.querySelector(
        ".ai-modal-buttons button"
    );

    generateButton.disabled = true;
    generateButton.textContent = "Generating...";

    try {
        const aiMap = await generateAIMap(topic);

        if (!aiMap) return;

        nodes = [];
        nextId = 1;

        const rootId = nextId++;

        nodes.push({
            id: rootId,
            parent: null,
            text: aiMap.topic,
            expanded: true
        });

        aiMap.branches.forEach(branch => {
            const branchId = nextId++;

            nodes.push({
                id: branchId,
                parent: rootId,
                text: branch.name,
                expanded: true
            });

            branch.children.forEach(child => {
                nodes.push({
                    id: nextId++,
                    parent: branchId,
                    text: child,
                    expanded: true
                });
            });
        });

        currentMapId = Date.now();

        maps.push({
            id: currentMapId,
            title: aiMap.topic,
            nodes: JSON.parse(JSON.stringify(nodes)),
            nextId
        });

        saveMaps();

        selectedNode = null;

        renderMap();
        fitToScreen();
        closeAIGenerator();

    } catch (error) {
        console.error(error);
        alert("Something went wrong while creating the mind map.");
    } finally {
        generateButton.disabled = false;
        generateButton.textContent = "Generate";
    }
}
function expandTopicWithAI() {
    if (selectedNode === null) {
        alert("Please select a topic first.");
        return;
    }

    const node = nodes.find(n => n.id === selectedNode);

    if (!node) return;

    document.getElementById("aiExpandModal").style.display = "flex";

    document.getElementById("aiExpandStatus").textContent =
        "Selected topic: " + node.text;
}

function closeAIExpand() {
    document.getElementById("aiExpandModal").style.display = "none";
}

/* =====================================
   COMPLETE AI TOOLKIT
   Set window.MINDMAP_API_BASE to the deployed API origin when the
   frontend and API are hosted on different domains.
===================================== */

const MINDMAP_API_BASE = String(window.MINDMAP_API_BASE || "").replace(/\/$/, "");

async function mindMapAIRequest(path, payload) {
    const response = await fetch(MINDMAP_API_BASE + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The AI request could not be completed.");
    return data;
}

async function checkMindMapAI() {
    const response = await fetch(MINDMAP_API_BASE + "/api/ai-status");
    if (!response.ok) throw new Error("AI service is unavailable.");
    return response.json();
}

function makeMindMapFromAI(aiMap) {
    if (!aiMap || !Array.isArray(aiMap.branches)) {
        throw new Error("The AI returned an incomplete mind map.");
    }
    const rootText = String(aiMap.topic || "New mind map").trim();
    const rootId = 1;
    const newNodes = [{ id: rootId, parent: null, text: rootText, expanded: true }];
    let id = 2;

    aiMap.branches.forEach((branch) => {
        if (!branch || !String(branch.name || "").trim()) return;
        const branchId = id++;
        newNodes.push({
            id: branchId,
            parent: rootId,
            text: String(branch.name).trim(),
            expanded: true
        });
        (Array.isArray(branch.children) ? branch.children : []).forEach((child) => {
            const label = String(child || "").trim();
            if (!label) return;
            newNodes.push({
                id: id++,
                parent: branchId,
                text: label,
                expanded: true
            });
        });
    });

    if (newNodes.length < 2) throw new Error("The AI did not return enough map content.");
    nodes = newNodes;
    nextId = id;
    selectedNode = null;
    currentMapId = Date.now();
    maps.push({
        id: currentMapId,
        title: rootText,
        nodes: JSON.parse(JSON.stringify(nodes)),
        nextId
    });
    saveMaps();
    renderMap();
    fitToScreen();
}

async function generateAIMap(topic) {
    const data = await mindMapAIRequest("/api/generate-map", { topic });
    return data.mindMap;
}

async function openAIGenerator() {
    closeCreateMenu();
    const modal = document.getElementById("aiGeneratorModal");
    const status = document.getElementById("aiStatus");
    modal.style.display = "flex";
    status.textContent = "Checking AI availability...";
    try {
        const data = await checkMindMapAI();
        status.textContent = data.configured
            ? "AI is connected and ready."
            : "Backend is online, but its API key still needs configuration.";
    } catch (error) {
        status.textContent = "AI server is not connected. " + error.message;
    }
}

async function generateMapFromAI() {
    const input = document.getElementById("aiTopicInput");
    const topic = input.value.trim();
    if (!topic) {
        alert("Please enter a topic.");
        input.focus();
        return;
    }

    const button = document.querySelector("#aiGeneratorModal .ai-modal-buttons button");
    const status = document.getElementById("aiStatus");
    button.disabled = true;
    button.textContent = "Generating...";
    status.textContent = "Building your mind map. This may take a moment.";

    try {
        const aiMap = await generateAIMap(topic);
        makeMindMapFromAI(aiMap);
        closeAIGenerator();
    } catch (error) {
        status.textContent = error.message;
        console.error("AI map generation:", error);
    } finally {
        button.disabled = false;
        button.textContent = "Generate";
    }
}

function getSelectedNodeContext(node) {
    const parent = nodes.find((item) => item.id === node.parent);
    return parent ? "Parent topic: " + parent.text : "Main map topic";
}

function expandTopicWithAI() {
    if (selectedNode === null) {
        alert("Please select a topic first.");
        return;
    }
    const node = nodes.find((item) => item.id === selectedNode);
    if (!node) return;
    document.getElementById("aiExpandModal").style.display = "flex";
    document.getElementById("aiExpandStatus").textContent =
        "Selected topic: " + node.text + ". Choose Expand to add AI-generated branches.";
}

function closeAIExpand() {
    document.getElementById("aiExpandModal").style.display = "none";
}

async function generateAIExpansion() {
    const node = nodes.find((item) => item.id === selectedNode);
    if (!node) {
        alert("Select a topic first.");
        return;
    }
    const status = document.getElementById("aiExpandStatus");
    const button = document.querySelector("#aiExpandModal .ai-modal-buttons button");
    button.disabled = true;
    button.textContent = "Expanding...";
    status.textContent = "AI is developing this topic...";
    try {
        const data = await mindMapAIRequest("/api/expand-topic", {
            topic: node.text,
            context: getSelectedNodeContext(node),
            depth: 2
        });
        let added = 0;
        data.branches.forEach((branch) => {
            const branchId = nextId++;
            nodes.push({
                id: branchId,
                parent: node.id,
                text: branch.name,
                expanded: true
            });
            added++;
            (branch.children || []).forEach((child) => {
                nodes.push({
                    id: nextId++,
                    parent: branchId,
                    text: child,
                    expanded: true
                });
                added++;
            });
        });
        node.expanded = true;
        renderMap();
        fitToScreen();
        status.textContent = "Added " + added + " new topics.";
        saveCurrentMap();
        setTimeout(closeAIExpand, 700);
    } catch (error) {
        status.textContent = error.message;
        console.error("AI expansion:", error);
    } finally {
        button.disabled = false;
        button.textContent = "Expand";
    }
}

function openAIExplain() {
    if (selectedNode === null) {
        alert("Select a topic first.");
        return;
    }
    const node = nodes.find((item) => item.id === selectedNode);
    if (!node) return;
    document.getElementById("aiExplainModal").style.display = "flex";
    document.getElementById("aiExplainTitle").textContent = "Explain: " + node.text;
    document.getElementById("aiExplainContent").textContent = "Preparing explanation...";
    requestAIExplanation(node);
}

async function requestAIExplanation(node) {
    const content = document.getElementById("aiExplainContent");
    try {
        const data = await mindMapAIRequest("/api/explain-topic", {
            topic: node.text,
            context: getSelectedNodeContext(node)
        });
        content.textContent = data.explanation;
    } catch (error) {
        content.textContent = error.message;
    }
}

function closeAIExplain() {
    document.getElementById("aiExplainModal").style.display = "none";
}

function openAIImport() {
    closeCreateMenu();
    document.getElementById("aiImportModal").style.display = "flex";
    document.getElementById("aiImportStatus").textContent =
        "Paste study notes or choose a text-based PDF.";
}

function closeAIImport() {
    document.getElementById("aiImportModal").style.display = "none";
}

async function extractTextFromPDF(file, onProgress = () => {}) {
    if (!window.pdfjsLib) {
        throw new Error("PDF reader could not load. Refresh the page and try again.");
    }

    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    const pageTexts = [];
    const maxPages = Math.min(pdf.numPages, 40);
    const needsOCR = [];\n    let currentOCRPage = 0;

    // First use embedded/selectable text. Only scanned or nearly-empty pages need OCR.
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber++) {
        onProgress("Reading PDF page " + pageNumber + " of " + maxPages + "...");
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const extracted = content.items.map((item) => item.str || "").join(" ").trim();
        pageTexts.push(extracted);
        if (extracted.length < 30) needsOCR.push(pageNumber);
    }

    if (needsOCR.length) {
        if (!window.Tesseract) {
            throw new Error("OCR could not load. Check your internet connection, refresh the page, and try again.");
        }

        onProgress("Scanned pages detected. Starting OCR...");
        let worker;
        try {
            worker = await window.Tesseract.createWorker("eng", 1, {
                logger: (message) => {
                    if (message.status === "recognizing text") {
                        const pageIndex = Math.max(0, needsOCR.indexOf(currentOCRPage));
                        const percent = Math.round((message.progress || 0) * 100);
                        onProgress("Reading scanned page " + currentOCRPage + " of " + maxPages + " (" + percent + "%)...");
                    }
                }
            });

            for (const pageNumber of needsOCR) {
                currentOCRPage = pageNumber;
                onProgress("Preparing OCR for scanned page " + pageNumber + " of " + maxPages + "...");
                const page = await pdf.getPage(pageNumber);
                const viewport = page.getViewport({ scale: 2 });
                const canvas = document.createElement("canvas");
                canvas.width = Math.ceil(viewport.width);
                canvas.height = Math.ceil(viewport.height);
                const context = canvas.getContext("2d", { willReadFrequently: true });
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

    return pageTexts.join("\n").slice(0, 30000);
}

async function createMapFromNotes() {
    const notes = document.getElementById("aiNotesInput").value.trim();
    const fileInput = document.getElementById("aiPdfInput");
    const file = fileInput.files && fileInput.files[0];
    const status = document.getElementById("aiImportStatus");
    const button = document.getElementById("aiImportGenerateButton");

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
        if (file) {
            status.textContent = "Extracting text from your PDF...";
            const extractedText = await extractTextFromPDF(file, (message) => { status.textContent = message; });
            if (extractedText.trim().length < 50) {
                throw new Error("We could not read enough text from this PDF. Try a clearer scan or paste the notes directly.");
            }
            status.textContent = "Creating a mind map from the PDF...";
            result = await mindMapAIRequest("/api/pdf-to-map", {
                filename: file.name,
                text: extractedText
            });
        } else {
            status.textContent = "Summarising your notes and organising the topics...";
            result = await mindMapAIRequest("/api/summarize", { text: notes });
            const summary = document.getElementById("aiSummaryContent");
            summary.textContent = result.summary || "Your notes have been organised into a mind map.";
            document.getElementById("aiSummaryModal").style.display = "flex";
            document.getElementById("aiSummaryTitle").textContent = result.title || "Notes summary";
            document.getElementById("aiSummaryPoints").textContent =
                (result.keyPoints || []).map((point) => "• " + point).join("\n");
        }
        makeMindMapFromAI(result.mindMap);
        closeAIImport();
    } catch (error) {
        status.textContent = error.message;
        console.error("AI notes/PDF import:", error);
    } finally {
        button.disabled = false;
        button.textContent = "Create mind map";
    }
}

function closeAISummary() {
    document.getElementById("aiSummaryModal").style.display = "none";
}
