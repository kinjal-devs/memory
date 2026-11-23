/* =====================================
   HTML ELEMENT REFERENCES
===================================== */

const svg = document.getElementById("canvas");
const map = document.getElementById("map");
// Compact, readable layout tuned for desktop and mobile canvases.
const LEVEL_GAP = 65;
const NODE_GAP = 46;
const NODE_MIN_WIDTH = 126;
const NODE_MAX_WIDTH = 268;
const DEFINITION_NODE_WIDTH = 420;
const NODE_HEIGHT = 38;
let columnOffsets = [0];
let columnWidths = [NODE_MIN_WIDTH];

let offsetX = 0;
let offsetY = 0;
let scale = 1;

/* =====================================
   MIND MAP DATA
===================================== */

// Initial topic data lives in topics.js; the editor owns the live, editable copy.
let nodes = JSON.parse(JSON.stringify(window.MINDMAP_DEFAULT_NODES));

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

    calculateMindMapPositions(root);

    // Curved connectors link each visible node to the next column.
    nodes.forEach(parent => {
        const parentPosition = positions[parent.id];
        if (!parentPosition || isDetailNode(parent)) return;
        const children = nodes.filter(child =>
            child.parent === parent.id && !isDetailNode(child) && positions[child.id]
        );
        children.forEach(child => {
            const childPosition = positions[child.id];
            const startX = parentPosition.x + parentPosition.width / 2;
            const endX = childPosition.x - childPosition.width / 2;
            const midX = (startX + endX) / 2;
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", `M ${startX} ${parentPosition.y} C ${midX} ${parentPosition.y}, ${midX} ${childPosition.y}, ${endX} ${childPosition.y}`);
            path.setAttribute("class", "connection");
            path.setAttribute("fill", "none");
            map.appendChild(path);
        });
    });

    nodes.forEach(node => {
        const pos = positions[node.id];
        if (pos && !isDetailNode(node)) drawNode(node, pos.x, pos.y);
    });

    updateTransform();
    renderColumnView();
    saveCurrentMap();
}


/* =====================================
   THREE-COLUMN CARD VIEW
   The SVG canvas remains available for export and as a fallback.
===================================== */
function renderColumnView() {
    const host = document.getElementById("columnView");
    if (!host) return;
    host.replaceChildren();

    const root = nodes.find(node => node.parent === null);
    if (!root) {
        const empty = document.createElement("div");
        empty.className = "column-empty";
        empty.textContent = "Create a map to start organizing your ideas.";
        host.appendChild(empty);
        return;
    }

    const childrenOf = id => nodes.filter(node => node.parent === id && !isDetailNode(node));
    const makeCard = (node, kind, active = false) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "topic-card " + kind + (active ? " is-active" : "");
        card.addEventListener("click", () => {
            selectedNode = node.id;
            renderMap();
        });
        const heading = document.createElement("span");
        heading.className = "topic-card-title";
        heading.textContent = node.text || "Untitled topic";
        card.appendChild(heading);
        const detail = getNodeDetail(node);
        if (detail) {
            const copy = document.createElement("span");
            copy.className = "topic-card-detail";
            copy.textContent = detail;
            card.appendChild(copy);
        }
        const childCount = childrenOf(node.id).length;
        if (childCount) {
            const meta = document.createElement("span");
            meta.className = "topic-card-meta";
            meta.textContent = childCount + (childCount === 1 ? " subtopic" : " subtopics");
            card.appendChild(meta);
        }
        return card;
    };

    const selected = nodes.find(node => node.id === selectedNode);
    const selectedDepth = selected ? getNodeDepth(selected) : -1;
    const activeStage = selectedDepth === 1 ? selected : selectedDepth >= 2
        ? nodes.find(node => node.id === selected.parent) : childrenOf(root.id)[0];

    const columns = [
        { title: "KEYWORD", subtitle: "Your central subject", items: [root], kind: "keyword-column" },
        { title: "SUBTOPICS", subtitle: "Main ideas and branches", items: childrenOf(root.id), kind: "stage-column" },
        { title: "DETAILS", subtitle: "Explore the selected idea", items: activeStage ? childrenOf(activeStage.id) : [], kind: "detail-column" }
    ];

    columns.forEach((column, index) => {
        const section = document.createElement("section");
        section.className = "topic-column " + column.kind;
        const head = document.createElement("div");
        head.className = "topic-column-heading";
        const label = document.createElement("span");
        label.className = "topic-column-kicker";
        label.textContent = column.title;
        const subtitle = document.createElement("span");
        subtitle.className = "topic-column-subtitle";
        subtitle.textContent = column.subtitle;
        head.append(label, subtitle);
        section.appendChild(head);

        const stack = document.createElement("div");
        stack.className = "topic-card-stack";
        if (!column.items.length) {
            const empty = document.createElement("p");
            empty.className = "column-empty";
            empty.textContent = index === 1 ? "Add your first subtopic to begin." : "Select a subtopic to see its details.";
            stack.appendChild(empty);
        } else {
            column.items.forEach(node => {
                const active = node.id === (index === 2 ? selectedNode : index === 1 ? (activeStage && activeStage.id) : selectedNode);
                stack.appendChild(makeCard(node, index === 0 ? "keyword-card" : index === 1 ? "stage-card" : "detail-card", active));
            });
        }
        section.appendChild(stack);
        host.appendChild(section);
    });
}

/* =====================================
   LEFT-TO-RIGHT COLUMN LAYOUT
===================================== */

const COLUMN_GAP = 86;
const COLUMN_NODE_GAP = 18;

function getNodeControlSpace(node) {
    const hasDetail = !!getNodeDetail(node);
    const hasChildren = nodes.some(item => item.parent === node.id && !isDetailNode(item));
    return (hasDetail ? 24 : 0) + (hasChildren ? 18 : 0);
}

function getNodeWidth(node) {
    const showsColumnDefinition = getNodeDepth(node) >= 2 && !!getNodeDetail(node);
    const hasExpandedDefinition = !!(node.definitionExpanded && getNodeDetail(node));
    if (showsColumnDefinition || hasExpandedDefinition) return 360;

    const longestLine = Math.max(...String(node.text || "").split(/\n/).map(line => line.length), 1);
    return Math.max(NODE_MIN_WIDTH, Math.min(NODE_MAX_WIDTH + 42, longestLine * 6.2 + 30 + getNodeControlSpace(node)));
}

function getDefinitionLines(value, charsPerLine) {
    const normalized = String(value || "").replace(/\s+/g, " ").trim();
    if (!normalized) return [];
    const sentences = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [normalized];
    const useBullets = sentences.length > 2;

    if (!useBullets) {
        return wrapNodeLabel(normalized, charsPerLine).map(text => ({
            text, bullet: false, continuation: false
        }));
    }

    const lines = [];
    sentences.forEach(sentence => {
        const wrapped = wrapNodeLabel(sentence.trim(), Math.max(12, charsPerLine - 2));
        wrapped.forEach((text, index) => {
            lines.push({ text, bullet: index === 0, continuation: index > 0 });
        });
    });
    return lines;
}

function isDetailNode(node) {
    return !!(node && (node.isDetail || node.type === "detail"));
}

function getNodeDetail(node) {
    if (!node) return "";
    const detailChild = nodes.find(item => item.parent === node.id && isDetailNode(item));
    return String(node.detail || (detailChild && detailChild.text) || "").trim();
}

function getSelectedPath(root) {
    const selected = nodes.find(node => node.id === selectedNode);
    if (!selected) return [root];
    const path = [];
    let current = selected;
    while (current) {
        path.unshift(current);
        if (current.parent === null) break;
        current = nodes.find(node => node.id === current.parent);
    }
    return path[0] && path[0].id === root.id ? path : [root];
}

function calculateMindMapPositions(root) {
    positions = {};
    const path = getSelectedPath(root);
    const columns = [[root]];

    // Keep all first-level topics visible; reveal the selected branch to the right.
    path.forEach(parent => {
        const children = nodes.filter(node =>
            node.parent === parent.id && !isDetailNode(node)
        );
        if (children.length) columns.push(children);
    });

    let left = 0;
    columns.forEach(column => {
        const width = Math.max(...column.map(node => getNodeWidth(node)));
        const totalHeight = column.reduce((sum, node) => sum + getNodeHeight(node), 0)
            + COLUMN_NODE_GAP * Math.max(0, column.length - 1);
        let top = -totalHeight / 2;

        column.forEach(node => {
            const nodeWidth = getNodeWidth(node);
            const nodeHeight = getNodeHeight(node);
            positions[node.id] = {
                x: left + width / 2,
                y: top + nodeHeight / 2,
                width: nodeWidth,
                height: nodeHeight
            };
            top += nodeHeight + COLUMN_NODE_GAP;
        });
        left += width + COLUMN_GAP;
    });
}

/* =====================================
   NODE VISIBILITY
===================================== */

function isVisible(node) {
    return !!(node && positions[node.id]);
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
    const charsPerLine = Math.max(14, Math.floor((width - 44) / 7));
    const titleLines = wrapNodeLabel(node.text, charsPerLine).length;
    const detail = (node.definitionExpanded || getNodeDepth(node) >= 2) ? getNodeDetail(node) : "";
    const detailLines = detail ? getDefinitionLines(detail, Math.max(24, Math.floor((width - 40) / 9))).length : 0;
    return Math.max(NODE_HEIGHT, 16 + titleLines * 17 + (detailLines ? 12 + detailLines * 23 : 0) + 14);
}


function drawNode(node, x, y) {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const depth = getNodeDepth(node);
    const height = getNodeHeight(node);
    const width = getNodeWidth(node);
    group.setAttribute("class", "node level-" + Math.min(depth, 6) +
        (depth === 1 ? " main-topic" : depth === 2 ? " sub-topic" : " detail-topic") +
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

    const charsPerLine = Math.max(14, Math.floor((width - 44) / 7));
    const titleLines = wrapNodeLabel(node.text, charsPerLine);
    const detailText = (node.definitionExpanded || depth >= 2) ? getNodeDetail(node) : "";
    const detailLines = detailText ? getDefinitionLines(detailText, Math.max(24, Math.floor((width - 40) / 9))) : [];
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", 12);
    label.setAttribute("class", "node-label");
    label.setAttribute("y", 18);
    titleLines.forEach((line, index) => {
        const tspan = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
        tspan.setAttribute("x", 12);
        if (index > 0) tspan.setAttribute("dy", 17);
        tspan.textContent = line;
        label.appendChild(tspan);
    });
    group.appendChild(label);

    if (detailLines.length) {
        const detailLabel = document.createElementNS("http://www.w3.org/2000/svg", "text");
        detailLabel.setAttribute("x", 16);
        detailLabel.setAttribute("y", 18 + titleLines.length * 17 + 12);
        detailLabel.setAttribute("class", "node-description");
        detailLines.forEach((line, index) => {
            const tspan = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
            const lineX = line.bullet ? 16 : (line.continuation ? 32 : 16);
            tspan.setAttribute("x", lineX);
            if (index > 0) tspan.setAttribute("dy", 23);
            tspan.textContent = line.bullet ? "• " + line.text : line.text;
            detailLabel.appendChild(tspan);
        });
        group.appendChild(detailLabel);
    }

    const definition = getNodeDetail(node);
    if (definition && depth < 2) {
        const infoCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        infoCircle.setAttribute("cx", width - (nodes.some(item => item.parent === node.id && !isDetailNode(item)) ? 31 : 13));
        infoCircle.setAttribute("cy", height / 2);
        infoCircle.setAttribute("r", 8);
        infoCircle.setAttribute("class", "definition-circle");
        group.appendChild(infoCircle);

        const infoSymbol = document.createElementNS("http://www.w3.org/2000/svg", "text");
        infoSymbol.setAttribute("x", width - (nodes.some(item => item.parent === node.id && !isDetailNode(item)) ? 31 : 13));
        infoSymbol.setAttribute("y", height / 2 + 1);
        infoSymbol.setAttribute("class", "definition-symbol");
        infoSymbol.textContent = "i";
        group.appendChild(infoSymbol);

        const toggleDefinition = event => {
            event.stopPropagation();
            node.definitionExpanded = !node.definitionExpanded;
            selectedNode = node.id;
            renderMap();
        };
        infoCircle.addEventListener("click", toggleDefinition);
        infoSymbol.style.pointerEvents = "all";
        infoSymbol.addEventListener("click", toggleDefinition);
    }

    const children = nodes.filter(item => item.parent === node.id && !isDetailNode(item));
    if (children.length > 0) {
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
            renderMap();
        };
        circle.addEventListener("click", toggleNode);
        symbol.style.pointerEvents = "all";
        symbol.addEventListener("click", toggleNode);
    }

    group.addEventListener("click", event => {
        event.stopPropagation();
        selectedNode = selectedNode === node.id ? node.parent : node.id;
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
        expanded: false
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
/* =====================================
   COMPLETE AI TOOLKIT
   Set window.MINDMAP_API_BASE to the deployed API origin when the
   frontend and API are hosted on different domains.
===================================== */

const MINDMAP_API_BASE = String(window.MINDMAP_API_BASE || "").replace(/\/$/, "");

async function mindMapAIRequest(path, payload, requestOptions = {}) {
    const response = await fetch(MINDMAP_API_BASE + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        ...(requestOptions.signal ? { signal: requestOptions.signal } : {})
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

function makeMindMapFromAI(aiMap, sourceText = "") {
    if (!aiMap || !Array.isArray(aiMap.branches)) {
        throw new Error("The AI returned an incomplete mind map.");
    }
    const rootText = String(aiMap.topic || "New mind map").trim();
    const newNodes = [{ id: 1, parent: null, text: rootText, expanded: true, type: "root" }];
    let id = 2;

    function addTreeItem(item, parentId) {
        if (newNodes.length >= 10000) return;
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
        if (explanation && newNodes.length < 10000) {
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
        nextId,
        sourceText: String(sourceText || "").slice(0, 180000)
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

async function generateAIMap(topic, signal) {
    const preferences = getGenerationFocus();
    const data = await mindMapAIRequest(
        "/api/generate-map",
        { topic, ...preferences },
        { signal }
    );
    return data.mindMap;
}

let aiGenerationController = null;

function closeAIGenerator() {
    // Cancel an in-progress request as well as closing the dialog.
    if (aiGenerationController) {
        aiGenerationController.abort();
        aiGenerationController = null;
    }

    const modal = document.getElementById("aiGeneratorModal");
    if (modal) {
        modal.style.display = "none";
        modal.setAttribute("aria-hidden", "true");
    }

    const button = document.querySelector("#aiGeneratorModal .ai-modal-buttons button");
    if (button) {
        button.disabled = false;
        button.textContent = "Generate";
    }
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
    const controller = new AbortController();
    aiGenerationController = controller;
    button.disabled = true;
    button.textContent = "Generating...";
    status.textContent = "Building a detailed map with nested notes. You can cancel at any time.";

    try {
        const aiMap = await generateAIMap(topic, controller.signal);
        if (controller.signal.aborted) return;
        makeMindMapFromAI(aiMap);
        closeAIGenerator();
    } catch (error) {
        if (error.name !== "AbortError") {
            status.textContent = error.message;
            console.error("AI map generation:", error);
        }
    } finally {
        if (aiGenerationController === controller) {
            aiGenerationController = null;
            button.disabled = false;
            button.textContent = "Generate";
        }
    }
}

function getSelectedNodeContext(node) {
    const path = [];
    let current = node;
    while (current) {
        path.unshift(current.text);
        current = nodes.find((item) => item.id === current.parent);
    }
    const descendants = [];
    function collect(parentId, depth = 1) {
        nodes.filter((item) => item.parent === parentId).forEach((child) => {
            descendants.push("  ".repeat(Math.min(depth, 8)) + child.text);
            collect(child.id, depth + 1);
        });
    }
    collect(node.id);
    return "Topic path: " + path.join(" > ") + "\nExisting selected-topic material:\n" +
        (descendants.join("\n") || "No existing child nodes.");
}

let aiExpandTargetId = null;

function expandTopicWithAI() {
    if (selectedNode === null) {
        alert("Please select a topic first.");
        return;
    }
    const node = nodes.find((item) => item.id === selectedNode);
    if (!node) return;
    aiExpandTargetId = node.id;
    document.getElementById("aiExpandSelectedTopic").textContent =
        "Selected topic: " + node.text + ". Choose your information source.";
    document.getElementById("aiExpandChooser").hidden = false;
    document.getElementById("aiExpandSourcePanel").hidden = true;
    document.getElementById("aiExpandInternetPanel").hidden = true;
    document.getElementById("aiExpandStatus").textContent = "Choose a source to continue.";
    document.getElementById("aiExpandSources").replaceChildren();
    document.getElementById("aiExpandModal").style.display = "flex";
}

function chooseAIExpandSource(mode) {
    document.getElementById("aiExpandChooser").hidden = true;
    document.getElementById("aiExpandSourcePanel").hidden = mode !== "source";
    document.getElementById("aiExpandInternetPanel").hidden = mode !== "internet";
    document.getElementById("aiExpandStatus").textContent = "";
}

function backToAIExpandChoices() {
    document.getElementById("aiExpandChooser").hidden = false;
    document.getElementById("aiExpandSourcePanel").hidden = true;
    document.getElementById("aiExpandInternetPanel").hidden = true;
    document.getElementById("aiExpandStatus").textContent = "Choose a source to continue.";
}

function closeAIExpand() {
    document.getElementById("aiExpandModal").style.display = "none";
}

function showAIExpandSources(sources) {
    const container = document.getElementById("aiExpandSources");
    container.replaceChildren();
    if (!Array.isArray(sources) || !sources.length) return;
    const heading = document.createElement("strong");
    heading.textContent = "Web sources used";
    container.appendChild(heading);
    sources.forEach((source) => {
        if (!source || !/^https?:\/\//i.test(source.url || "")) return;
        const link = document.createElement("a");
        link.href = source.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = source.title || source.url;
        container.appendChild(link);
    });
}

async function generateAIExpansion(mode = "source") {
    const node = nodes.find((item) => item.id === aiExpandTargetId);
    if (!node) {
        document.getElementById("aiExpandStatus").textContent = "The selected topic is no longer available. Close this window and select it again.";
        return;
    }
    const status = document.getElementById("aiExpandStatus");
    const buttons = Array.from(document.querySelectorAll("#aiExpandModal button"));
    buttons.forEach((button) => { button.disabled = true; });
    status.textContent = mode === "internet" ? "Searching real websites for this topic..." : "Using the study source already saved with this mind map...";
    document.getElementById("aiExpandSources").replaceChildren();
    try {
        const savedMap = maps.find((item) => item.id === currentMapId);
        const sourceText = mode === "source" ? String(savedMap?.sourceText || getSelectedNodeContext(node)) : "";
        const data = await mindMapAIRequest("/api/expand-topic", {
            topic: node.text, context: getSelectedNodeContext(node), mode, sourceText
        });
        let added = 0;
        function appendExpandedItem(item, parentId) {
            if (nodes.length >= 10000) return;
            const value = typeof item === "string" ? { name: item } : (item || {});
            const title = String(value.name || value.title || value.text || "").trim();
            if (!title) return;
            const itemId = nextId++;
            nodes.push({ id: itemId, parent: parentId, text: title, type: String(value.type || "concept"), expanded: false });
            added++;
            const explanation = String(value.detail || value.content || value.explanation || "").trim();
            if (explanation && nodes.length < 10000) {
                nodes.push({ id: nextId++, parent: itemId, text: explanation, type: "detail", expanded: false, isDetail: true });
                added++;
            }
            (Array.isArray(value.children) ? value.children : []).forEach(child => appendExpandedItem(child, itemId));
        }
        (Array.isArray(data.branches) ? data.branches : []).forEach(branch => appendExpandedItem(branch, node.id));
        if (!added) throw new Error("The AI did not return enough subtopics. Please try again.");
        node.expanded = true;
        renderMap();
        fitToScreen();
        saveCurrentMap();
        status.textContent = "Added " + added + " detailed topics across all returned levels.";
        showAIExpandSources(data.sources);
    } catch (error) {
        status.textContent = error.message || "AI expansion failed. Please try again.";
        console.error("AI expansion:", error);
    } finally {
        buttons.forEach((button) => { button.disabled = false; });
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


/* Theme picker for the three visual palettes. */
(function initializeThemePicker() {
    const picker = document.getElementById("mindmapTheme");
    if (!picker) return;
    const savedTheme = localStorage.getItem("mindmapVisualTheme") || "dark";
    document.documentElement.setAttribute("data-theme", savedTheme);
    picker.value = savedTheme;
    picker.addEventListener("change", () => {
        const theme = ["dark", "strawberry", "raspberry"].includes(picker.value)
            ? picker.value : "dark";
        document.documentElement.setAttribute("data-theme", theme);
        localStorage.setItem("mindmapVisualTheme", theme);
    });
})();
