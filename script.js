/* =====================================
   HTML ELEMENT REFERENCES
===================================== */

const svg = document.getElementById("canvas");
const map = document.getElementById("map");
// Compact, readable layout tuned for desktop and mobile canvases.
const LEVEL_GAP = 45; // horizontal gap between depth columns
const NODE_GAP = 25; // vertical gap between sibling topics
const NODE_MIN_WIDTH = 126;
const NODE_MAX_WIDTH = 268;
const NODE_HEIGHT = 38;
let columnOffsets = [0];
let columnWidths = [NODE_MIN_WIDTH];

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

/* =====================================
   RESPONSIVE NAVIGATION
===================================== */
function openSavedMaps() {
    saveCurrentMap();
    renderSavedMapsList();
    const modal = document.getElementById("savedMapsModal");
    modal.style.display = "flex";
    modal.setAttribute("aria-hidden", "false");
}

function closeSavedMaps() {
    const modal = document.getElementById("savedMapsModal");
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
}

function renderSavedMapsList() {
    const list = document.getElementById("savedMapsList");
    if (!list) return;
    list.innerHTML = "";

    if (!maps.length) {
        const empty = document.createElement("p");
        empty.className = "saved-maps-empty";
        empty.textContent = "No saved maps yet. Create a map to see it here.";
        list.appendChild(empty);
        return;
    }

    maps.forEach(savedMap => {
        const item = document.createElement("button");
        item.className = "saved-map-item" + (savedMap.id === currentMapId ? " current" : "");
        item.type = "button";
        const title = document.createElement("span");
        title.className = "saved-map-title";
        title.textContent = savedMap.title || "Untitled map";
        const meta = document.createElement("small");
        meta.textContent = (Array.isArray(savedMap.nodes) ? savedMap.nodes.length : 0) + " topics";
        item.append(title, meta);
        item.addEventListener("click", () => switchToSavedMap(savedMap.id));
        list.appendChild(item);
    });
}

function switchToSavedMap(id) {
    const savedMap = maps.find(item => item.id === id);
    if (!savedMap) return;
    saveCurrentMap();
    currentMapId = savedMap.id;
    nodes = JSON.parse(JSON.stringify(savedMap.nodes || []));
    const highestId = nodes.reduce((highest, node) => Math.max(highest, Number(node.id) || 0), 0);
    nextId = Number(savedMap.nextId) > highestId ? Number(savedMap.nextId) : highestId + 1;
    selectedNode = null;
    closeSavedMaps();
    renderMap();
    fitToScreen();
}

function toggleMoreMenu(forceOpen) {
    const modal = document.getElementById("moreToolsModal");
    if (!modal) return;
    const shouldOpen = typeof forceOpen === "boolean"
        ? forceOpen
        : modal.getAttribute("aria-hidden") === "true";
    modal.style.display = shouldOpen ? "flex" : "none";
    modal.setAttribute("aria-hidden", shouldOpen ? "false" : "true");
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

    columnOffsets = [];
    columnWidths = [];
    calculateMindMapPositions(root);

    // DRAW CONNECTIONS

    nodes.forEach(node => {

        if (node.parent === null || !isVisible(node)) return;

        const parent = nodes.find(n => n.id === node.parent);

        if (!parent) return;

        const p = positions[parent.id];
        const c = positions[node.id];

        if (!p || !c) return;

        const goesRight = c.x >= p.x;
        const startX = p.x + (goesRight ? p.width / 2 : -p.width / 2);
        const endX = c.x + (goesRight ? -c.width / 2 : c.width / 2);
        const startY = p.y;
        const endY = c.y;
        const bend = Math.max(30, Math.abs(endX - startX) * 0.46);
        const controlX = startX + (goesRight ? bend : -bend);

        const path = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "path"
        );

        path.setAttribute(
            "d",
            `M ${startX} ${startY}
             C ${controlX} ${startY},
               ${controlX} ${endY},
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

function getNodeWidth(node) {
    const longestLine = Math.max(...String(node.text || "").split(/\n/).map(line => line.length), 1);
    return Math.max(NODE_MIN_WIDTH, Math.min(NODE_MAX_WIDTH, longestLine * 6.2 + 30));
}

function getVisibleChildren(node) {
    return node.expanded ? nodes.filter(item => item.parent === node.id) : [];
}

function measureVisibleColumns(node, depth) {
    columnWidths[depth] = Math.max(columnWidths[depth] || 0, getNodeWidth(node));
    getVisibleChildren(node).forEach(child => measureVisibleColumns(child, depth + 1));
}

function getSubtreeHeight(node) {
    const height = getNodeHeight(node);
    const children = getVisibleChildren(node);
    if (!children.length) return height;
    const childrenHeight = children.reduce((sum, child) => sum + getSubtreeHeight(child), 0)
        + NODE_GAP * (children.length - 1);
    return Math.max(height, childrenHeight);
}

function getRadialColumnX(depth, side, nodeWidth) {
    let distance = (columnWidths[0] || NODE_MIN_WIDTH) / 2 + LEVEL_GAP;
    for (let level = 1; level < depth; level++) {
        distance += (columnWidths[level] || NODE_MIN_WIDTH) + LEVEL_GAP;
    }
    distance += nodeWidth / 2;
    return side * distance;
}

function placeRadialSubtree(node, depth, side, centerY) {
    const width = getNodeWidth(node);
    const height = getNodeHeight(node);
    positions[node.id] = {
        x: depth === 0 ? 0 : getRadialColumnX(depth, side, width),
        y: centerY,
        width,
        height
    };

    const children = getVisibleChildren(node);
    if (!children.length) return;

    const totalHeight = children.reduce((sum, child) => sum + getSubtreeHeight(child), 0)
        + NODE_GAP * (children.length - 1);
    let cursorY = centerY - totalHeight / 2;

    children.forEach(child => {
        const childHeight = getSubtreeHeight(child);
        const childCenter = cursorY + childHeight / 2;
        placeRadialSubtree(child, depth + 1, side, childCenter);
        cursorY += childHeight + NODE_GAP;
    });
}

function calculateMindMapPositions(root) {
    measureVisibleColumns(root, 0);
    positions[root.id] = {
        x: 0,
        y: 0,
        width: getNodeWidth(root),
        height: getNodeHeight(root)
    };

    const children = getVisibleChildren(root);
    const left = [];
    const right = [];
    children.forEach((child, index) => (index % 2 === 0 ? right : left).push(child));

    [right, left].forEach((sideChildren, sideIndex) => {
        if (!sideChildren.length) return;
        const side = sideIndex === 0 ? 1 : -1;
        const totalHeight = sideChildren.reduce((sum, child) => sum + getSubtreeHeight(child), 0)
            + NODE_GAP * (sideChildren.length - 1);
        let cursorY = -totalHeight / 2;

        sideChildren.forEach(child => {
            const childHeight = getSubtreeHeight(child);
            placeRadialSubtree(child, 1, side, cursorY + childHeight / 2);
            cursorY += childHeight + NODE_GAP;
        });
    });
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

function getNodeDepth(node) {
    let depth = 0;
    let parentId = node.parent;
    while (parentId !== null) {
        const parent = nodes.find(item => item.id === parentId);
        if (!parent) break;
        depth += 1;
        parentId = parent.parent;
    }
    return depth;
}

function wrapNodeLabel(value, maxChars = 40) {
    const words = String(value || "").trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    words.forEach(word => {
        // Break unusually long words rather than hiding their remaining text.
        while (word.length > maxChars) {
            if (line) {
                lines.push(line);
                line = "";
            }
            lines.push(word.slice(0, maxChars));
            word = word.slice(maxChars);
        }
        const candidate = line ? line + " " + word : word;
        if (candidate.length <= maxChars) line = candidate;
        else {
            if (line) lines.push(line);
            line = word;
        }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [""];
}

function getNodeHeight(node) {
    const width = getNodeWidth(node);
    const charsPerLine = Math.max(14, Math.floor((width - 40) / 6.2));
    const titleLines = wrapNodeLabel(node.text, charsPerLine).length;
    return Math.max(NODE_HEIGHT, titleLines * 14 + 20);
}


function drawNode(node, x, y) {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const depth = getNodeDepth(node);
    const height = getNodeHeight(node);
    const width = getNodeWidth(node);
    group.setAttribute("class", "node level-" + Math.min(depth, 6) +
        (node.parent === null ? " root" : "") +
        (node.isDetail || node.type === "detail" ? " detail" : "") +
        (selectedNode === node.id ? " selected" : ""));
    group.setAttribute("transform", `translate(${x - width / 2}, ${y - height / 2})`);

    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("width", width);
    rect.setAttribute("height", height);
    group.appendChild(rect);

    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = node.text;
    group.appendChild(title);

    const charsPerLine = Math.max(14, Math.floor((width - 40) / 6.2));
    const titleLines = wrapNodeLabel(node.text, charsPerLine);
    // Explanations live in separate child nodes and are not printed inside parents.
    const lineHeight = 14;
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", 12);
    label.setAttribute("class", "node-label");
    const firstY = height / 2 - ((titleLines.length - 1) * lineHeight) / 2 + 4;
    label.setAttribute("y", firstY);
    titleLines.forEach((line, index) => {
        const tspan = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
        tspan.setAttribute("x", 12);
        if (index > 0) tspan.setAttribute("dy", lineHeight);
        tspan.textContent = line;
        label.appendChild(tspan);
    });
    group.appendChild(label);

    const children = nodes.filter(item => item.parent === node.id);
    if (children.length > 0 || node.detail) {
        const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        circle.setAttribute("cx", width - 13);
        circle.setAttribute("cy", height / 2);
        circle.setAttribute("r", 8);
        circle.setAttribute("class", "expand-circle");
        group.appendChild(circle);

        const symbol = document.createElementNS("http://www.w3.org/2000/svg", "text");
        symbol.setAttribute("x", width - 13);
        symbol.setAttribute("y", height / 2 + 1);
        symbol.setAttribute("class", "expand-symbol");
        symbol.textContent = node.expanded ? "−" : "›";
        group.appendChild(symbol);

        const toggleNode = event => {
            event.stopPropagation();
            selectedNode = node.id;
            node.expanded = !node.expanded;
            renderMap();
        };
        circle.addEventListener("click", toggleNode);
        symbol.style.pointerEvents = "all";
        symbol.addEventListener("click", toggleNode);
    }

    group.addEventListener("click", event => {
        event.stopPropagation();
        selectedNode = node.id;
        renderMap();
    });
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
        ...visibleNodes.map(p => p.x - p.width / 2)
    );

    const maxX = Math.max(
        ...visibleNodes.map(p => p.x + p.width / 2)
    );

    const positionedNodes = Object.entries(positions).map(([id, position]) => ({
        ...position,
        height: position.height || getNodeHeight(nodes.find(node => node.id === Number(id)) || { text: "" })
    }));

    const minY = Math.min(...positionedNodes.map(p => p.y - p.height / 2));
    const maxY = Math.max(...positionedNodes.map(p => p.y + p.height / 2));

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
            { id: 2, parent: 1, text: "Topic 1", expanded: false },
            { id: 3, parent: 1, text: "Topic 2", expanded: false },
            { id: 4, parent: 1, text: "Topic 3", expanded: false },
            { id: 5, parent: 2, text: "Subtopic 1", expanded: false },
            { id: 6, parent: 2, text: "Subtopic 2", expanded: false },
            { id: 7, parent: 3, text: "Subtopic 3", expanded: false },
            { id: 8, parent: 3, text: "Subtopic 4", expanded: false }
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
    const generateButton = document.getElementById("aiGenerateButton")
        || document.querySelector("#aiGeneratorModal .ai-modal-buttons button");

    if (!topic) {
        alert("Please enter a topic.");
        return;
    }

    if (generateButton) {
        generateButton.disabled = true;
        generateButton.textContent = "Generating...";
    }

    try {
        const aiMap = await generateAIMap(topic);
        if (!aiMap) throw new Error("The AI did not return a mind map.");

        // Use the same recursive converter as PDF/notes imports. This preserves
        // nested children and creates separate, expandable explanation nodes.
        makeMindMapFromAI(aiMap);
        closeAIGenerator();
    } catch (error) {
        console.error("Mind map generation failed:", error);
        alert(error.message || "Something went wrong while creating the mind map.");
    } finally {
        if (generateButton) {
            generateButton.disabled = false;
            generateButton.textContent = "Generate";
        }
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
    const newNodes = [{ id: 1, parent: null, text: rootText, expanded: true, type: "root" }];
    let id = 2;

    function addTreeItem(item, parentId) {
        if (newNodes.length >= 5000) return;
        const value = typeof item === "string" ? { name: item } : (item || {});
        const title = String(value.name || value.title || value.text || "").trim();
        if (!title) return;

        const thisId = id++;
        newNodes.push({
            id: thisId,
            parent: parentId,
            text: title,
            detail: "",
            type: String(value.type || "concept"),
            expanded: false
        });

        const explanation = String(value.detail || value.content || value.explanation || "").trim();
        if (explanation && newNodes.length < 5000) {
            newNodes.push({ id: id++, parent: thisId, text: explanation, type: "detail", expanded: false, isDetail: true });
        }
        (Array.isArray(value.children) ? value.children : []).forEach(child => addTreeItem(child, thisId));
    }

    aiMap.branches.forEach(branch => addTreeItem(branch, 1));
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

function getGenerationFocus(source = "topic") {
    const prefix = source === "import" ? "aiImport" : "ai";
    const focus = Array.from(document.querySelectorAll("#" + prefix + "FocusOptions input[type='checkbox']:checked"))
        .map(input => input.value);
    const customFocus = (document.getElementById(prefix + "CustomFocus")?.value || "").trim();
    return { focus, customFocus };
}

async function generateAIMap(topic) {
    const preferences = getGenerationFocus();
    const data = await mindMapAIRequest("/api/generate-map", { topic, ...preferences });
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
    status.textContent = "Building a detailed map with nested notes. This may take a little longer.";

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
    status.textContent = "Building a detailed, multi-level branch...";
    try {
        const data = await mindMapAIRequest("/api/expand-topic", {
            topic: node.text,
            context: getSelectedNodeContext(node)
        });
        let added = 0;
        function appendExpandedItem(item, parentId) {
            if (nodes.length >= 5000) return;
            const value = typeof item === "string" ? { name: item } : (item || {});
            const title = String(value.name || value.title || value.text || "").trim();
            if (!title) return;
            const itemId = nextId++;
            nodes.push({
                id: itemId,
                parent: parentId,
                text: title,
                type: String(value.type || "concept"),
                expanded: false
            });
            added++;
            const explanation = String(value.detail || value.content || value.explanation || "").trim();
            if (explanation && nodes.length < 5000) {
                nodes.push({
                    id: nextId++,
                    parent: itemId,
                    text: explanation,
                    type: "detail",
                    expanded: false,
                    isDetail: true
                });
                added++;
            }
            (Array.isArray(value.children) ? value.children : []).forEach(child => {
                appendExpandedItem(child, itemId);
            });
        }
        (Array.isArray(data.branches) ? data.branches : []).forEach(branch => {
            appendExpandedItem(branch, node.id);
        });
        if (!added) throw new Error("The AI did not return any new subtopics. Please try again.");
        node.expanded = true;
        renderMap();
        fitToScreen();
        status.textContent = "Added " + added + " detailed topics across all returned levels.";
        saveCurrentMap();
        setTimeout(closeAIExpand, 900);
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

// PDF / Notes import is isolated in pdf-import.js.
function openAIImport() { window.PDFNotesImport.open(); }
function openAIImportFocus() { window.PDFNotesImport.nextToFocus(); }
function backToAIImport() { window.PDFNotesImport.backToUpload(); }
function closeAIImport() { window.PDFNotesImport.close(); }
function createMapFromNotes() { return window.PDFNotesImport.createMap(); }
function closeAISummary() { window.PDFNotesImport.closeSummary(); }

