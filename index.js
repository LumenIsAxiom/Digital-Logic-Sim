// ================================
// Settings
// ================================

const INPUT_COUNTS = {
    AND: 2,
    OR: 2,
    NOT: 1,
    XOR: 2,
    NAND: 2,
    NOR: 2,
    XNOR: 2,
    Switch: 0,
    Bulb: 1
};

const WIRE_ON_COLOR = "rgb(235, 60, 60)";
const WIRE_OFF_COLOR = "rgb(20, 20, 20)";
const WIRE_WIDTH = 5;
const SVG_NS = "http://www.w3.org/2000/svg";

const CLICK_DISTANCE = 6;   // moving less than this many pixels counts as a tap/click, not a drag
const LONG_PRESS_MS = 500;  // hold this long on a touch screen to delete (= right-click)

const maxzoom = 2;
const minzoom = 0.5;
const gridsize = 25;
const PAN_SPEED = 8;
// ================================
// Page elements
// ================================

const workspace = document.querySelector("#workspace");
const wireLayer = document.querySelector("#wire-layer");
const tools = document.querySelectorAll(".tool");
const toolbar = document.querySelector("#toolbar");
const toolbox = document.querySelector("#tools");  // the scrolling list of tools inside the toolbar
const world = document.querySelector("#world");
const clearBtn = document.querySelector("#clear-btn");

// ================================
// State
// ================================

const gates = [];
const wires = [];
let nextId = 1;

let selectedPin = null; // the pin tapped first when wiring (see getPinInfo for its shape)
let wireDrag = null;    // { from, line } while dragging a new wire out of a pin
let toolDrag = null;    // { type, startX, startY, ghost } while pulling a gate out of the toolbar
let longPress = null;   // { timer, x, y } while a finger is held down (touch only)

let draggedEl = null;   // the gate element being moved (null = none)
let offsetX = 0;        // where inside the gate it was grabbed
let offsetY = 0;
let dragStartX = 0;     // where the pointer went down (to tell a tap from a drag)
let dragStartY = 0;

let zoom = 1;
let panX = 0;
let panY = 0;
const keysDown = new Set();
const activePointers = new Map(); // fingers/mouse dragging empty space: pointerId → { x, y }
let pinch = null;                 // { startDist, startZoom, worldMid } while two fingers pinch

// ================================
//  Camera Logic
// ================================

function applyCamera(){
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    workspace.style.backgroundSize = `${gridsize * zoom}px ${gridsize * zoom}px`;
    workspace.style.backgroundPosition = `${panX}px ${panY}px`;
}

document.addEventListener("keydown", (k) => {
    keysDown.add(k.key.toLowerCase());
});

document.addEventListener("keyup", (k) => {
    keysDown.delete(k.key.toLowerCase());
});

window.addEventListener("blur", () => keysDown.clear());

function clampZoom(z) {
    return Math.min(maxzoom, Math.max(minzoom, z));
}

function cameraLoop() {
    if (keysDown.has("w")) panY += PAN_SPEED;
    if (keysDown.has("s")) panY -= PAN_SPEED;
    if (keysDown.has("d")) panX -= PAN_SPEED;
    if (keysDown.has("a")) panX += PAN_SPEED;
    applyCamera();

    requestAnimationFrame(cameraLoop);
}
requestAnimationFrame(cameraLoop);

workspace.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = workspace.getBoundingClientRect();
    const before = getWorkspacePosition(e.clientX, e.clientY);
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    zoom = e.deltaY < 0 ? zoom * 1.1 : zoom / 1.1;
    zoom = clampZoom(zoom);
    panX = mouseX - before.x * zoom;
    panY = mouseY - before.y * zoom;
    applyCamera();
}, {passive: false});

// ================================
// Camera on touch screens (and mouse): drag empty space to pan, pinch to zoom
// ================================

function startCameraPointer(e) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    workspace.classList.add("panning");
    if (activePointers.size === 2) startPinch();
}

function moveCameraPointer(e) {
    const prev = activePointers.get(e.pointerId);
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
        // One finger (or the mouse) → slide the world along with it
        panX += dx;
        panY += dy;
        applyCamera();
    } else if (activePointers.size === 2) {
        updatePinch();
    }
}

function endCameraPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinch = null;
    if (activePointers.size === 0) workspace.classList.remove("panning");
}

// The middle point between the two fingers, and how far apart they are
function getPinchInfo() {
    const [a, b] = activePointers.values();
    return {
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2,
        dist: distance(a.x, a.y, b.x, b.y)
    };
}

function startPinch() {
    const p = getPinchInfo();
    pinch = {
        startDist: p.dist,
        startZoom: zoom,
        worldMid: getWorkspacePosition(p.midX, p.midY) // the world point between the fingers
    };
}

function updatePinch() {
    const p = getPinchInfo();
    // Fingers twice as far apart → twice the zoom
    zoom = clampZoom(pinch.startZoom * (p.dist / pinch.startDist));

    // Same idea as zooming toward the mouse: keep the world point that was
    // between the fingers under the fingers (this also pans when both fingers move)
    const rect = workspace.getBoundingClientRect();
    panX = (p.midX - rect.left) - pinch.worldMid.x * zoom;
    panY = (p.midY - rect.top) - pinch.worldMid.y * zoom;
    applyCamera();
}


// ================================
// Helpers
// ================================

function findGate(id) {
    return gates.find((gate) => gate.id === id);
}

// Turns a position on the screen into a position inside the workspace
function getWorkspacePosition(clientX, clientY) {
    const rect = workspace.getBoundingClientRect();
    return {
        x: (clientX - rect.left - panX) / zoom,
        y: (clientY - rect.top - panY) / zoom
    };
}

function getPinCenter(pin) {
    const rect = pin.getBoundingClientRect();
    return getWorkspacePosition(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

// Everything we need to know about a pin element, worked out from the page
function getPinInfo(pin) {
    const gateEl = pin.closest(".gate");        // the gate this pin is inside
    return {
        pin: pin,
        gate: findGate(Number(gateEl.dataset.id)), // dataset values are text, so turn it into a number
        kind: pin.classList.contains("output") ? "output" : "input",
        index: Number(pin.dataset.index)        // which input (only matters for inputs)
    };
}

function distance(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
}

// On touch screens the pointer "sticks" to the element it started on,
// so e.target is wrong when letting go. This asks what is really under the finger.
function elementUnder(e) {
    return document.elementFromPoint(e.clientX, e.clientY);
}

function deleteAll(){
    if (!confirm("Delete everything?")) return;
    for (const gate of [...gates]) {
        removeGate(gate);
    }
    simulate();
}


// ================================
// Long press (touch replacement for right-click)
// ================================

function startLongPress(e, action) {
    if (e.pointerType === "mouse") return; // mouse users right-click instead
    cancelLongPress();
    longPress = {
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
            longPress = null;
            if (navigator.vibrate) navigator.vibrate(30); // little buzz on phones that support it
            action();
        }, LONG_PRESS_MS)
    };
}

function cancelLongPress() {
    if (longPress !== null) {
        clearTimeout(longPress.timer);
        longPress = null;
    }
}


// ================================
// Logic
// ================================

function operation(gate, a, b) {
    switch (gate.type) {
        case "NOT":
            return !a;
        case "AND":
            return a && b;
        case "OR":
            return a || b;
        case "XOR":
            return a !== b;
        case "NAND":
            return !(a && b);
        case "NOR":
            return !(a || b);
        case "XNOR":
            return a === b;
        case "Bulb":
            return a;
        default:
            console.warn(`Unknown gate type: ${gate.type}`);
            return false;
    }
}

function getInputValue(gate, index) {
    const sourceId = gate.inputs[index];
    if (sourceId == null) return false; // nothing plugged in = OFF
    return findGate(sourceId).output;
}

function simulate() {
    // Repeat once per gate so the signal has time to travel through the whole circuit
    for (let pass = 0; pass < gates.length; pass++) {
        for (const gate of gates) {
            if (gate.type === "Switch") continue; // switches are set by clicking
            const a = getInputValue(gate, 0);
            const b = getInputValue(gate, 1);
            gate.output = operation(gate, a, b);
        }
    }
    render();
}


// ================================
// Drawing
// ================================

function render() {
    for (const wire of wires) {
        const source = findGate(wire.fromId);
        const color = source.output ? WIRE_ON_COLOR : WIRE_OFF_COLOR;
        wire.line.setAttribute("stroke", color);
    }

    for (const gate of gates) {
        gate.el.classList.toggle("on", gate.output);
    }
}

function setLine(line, start, end) {
    line.setAttribute("x1", start.x);
    line.setAttribute("y1", start.y);
    line.setAttribute("x2", end.x);
    line.setAttribute("y2", end.y);
}

function updateWire(wire) {
    const start = getPinCenter(wire.from);
    const end = getPinCenter(wire.to);
    setLine(wire.line, start, end);
    setLine(wire.hit, start, end);
}

function updateAllWires() {
    for (const wire of wires) {
        updateWire(wire);
    }
}


// ================================
// Selecting a pin (tap to wire)
// ================================

function selectPin(info) {
    clearSelection(); // un-highlight the old one first
    selectedPin = info;
    info.pin.classList.add("selected");
}

function clearSelection() {
    if (selectedPin !== null) {
        selectedPin.pin.classList.remove("selected");
    }
    selectedPin = null;
}

function handlePinClick(pin) {
    const info = getPinInfo(pin);

    // Nothing selected yet → select this pin
    if (selectedPin === null) {
        selectPin(info);
        return;
    }

    // Tapped the selected pin again → unselect it
    if (selectedPin.pin === pin) {
        clearSelection();
        return;
    }

    // Output + input → connect them
    if (tryConnect(selectedPin, info)) {
        clearSelection();
        simulate();
        return;
    }

    // Anything else (two inputs, two outputs, same gate) → switch to the new pin
    selectPin(info);
}


// ================================
// Dragging a wire out of a pin
// ================================

function startWireDrag(pin) {
    const line = document.createElementNS(SVG_NS, "line");
    line.classList.add("preview");
    const start = getPinCenter(pin);
    setLine(line, start, start);
    wireLayer.appendChild(line);

    wireDrag = { from: getPinInfo(pin), line: line };
}

function moveWireDrag(e) {
    const start = getPinCenter(wireDrag.from.pin);
    const end = getWorkspacePosition(e.clientX, e.clientY);
    setLine(wireDrag.line, start, end);
}

function endWireDrag(e) {
    wireDrag.line.remove();

    // Let go on another pin → try to connect.
    // Let go on the same pin → it was just a tap, handlePinClick deals with it.
    const target = elementUnder(e);
    if (target !== null && target.classList.contains("pin") && target !== wireDrag.from.pin) {
        if (tryConnect(wireDrag.from, getPinInfo(target))) {
            clearSelection();
            simulate();
        }
    }

    wireDrag = null;
}


// ================================
// Wires
// ================================

// Connects two pins if one is an output and the other an input on another gate.
// Works in both directions. Returns true if a wire was made.
function tryConnect(a, b) {
    if (a.kind === b.kind) return false; // need one output and one input
    if (a.gate === b.gate) return false; // no wiring a gate to itself

    const out = a.kind === "output" ? a : b;
    const inp = a.kind === "output" ? b : a;
    connectWire(out.gate, out.pin, inp.gate, inp.index, inp.pin);
    return true;
}

function connectWire(fromGate, fromPin, toGate, toIndex, toPin) {
    // An input can only have one wire, so remove the old one first
    const oldWire = wires.find((w) => w.to === toPin);
    if (oldWire !== undefined) {
        removeWire(oldWire);
    }

    toGate.inputs[toIndex] = fromGate.id;

    // The line you see...
    const line = document.createElementNS(SVG_NS, "line");
    line.classList.add("wire");
    line.setAttribute("stroke-width", WIRE_WIDTH);
    wireLayer.appendChild(line);

    // ...and a wider invisible line on top, so wires are easy to hit with a finger
    const hit = document.createElementNS(SVG_NS, "line");
    hit.classList.add("wire-hit");
    wireLayer.appendChild(hit);

    const wire = {
        from: fromPin,
        to: toPin,
        line: line,
        hit: hit,
        fromId: fromGate.id,
        toId: toGate.id,
        toIndex: toIndex
    };
    wires.push(wire);

    const deleteThisWire = () => {
        removeWire(wire);
        simulate();
    };

    hit.addEventListener("contextmenu", deleteThisWire); // right-click
    hit.addEventListener("pointerdown", (e) => {          // long press on touch
        startLongPress(e, deleteThisWire);
    });

    updateWire(wire);
}

function removeWire(wire) {
    const index = wires.indexOf(wire);
    if (index === -1) return; // already removed (right-click and long press can both fire)

    wire.line.remove();
    wire.hit.remove();
    wires.splice(index, 1);
    findGate(wire.toId).inputs[wire.toIndex] = null;
}


// ================================
// Gates
// ================================

function createGate(type, x, y) {
    const gate = {
        id: nextId,
        type: type,
        inputs: new Array(INPUT_COUNTS[type]).fill(null),
        output: false
    };
    nextId++;
    gates.push(gate);

    const el = document.createElement("div");
    el.classList.add("gate", type);
    el.textContent = type; // must come before adding pins, it wipes children
    el.dataset.id = gate.id;
    gate.el = el;

    addInputPins(gate);
    if (type !== "Bulb") addOutputPin(gate);

    const deleteThisGate = () => {
        removeGate(gate);
        simulate();
    };

    el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return; // main button / finger only (right-click deletes)
        startDrag(el, e);
        startLongPress(e, deleteThisGate);
    });

    el.addEventListener("contextmenu", deleteThisGate);

    // Put it on the page, then center it on (x, y) now that we know its size
    world.appendChild(el);
    el.style.left = x - el.offsetWidth / 2 + "px";
    el.style.top = y - el.offsetHeight / 2 + "px";

    simulate();
    return gate;
}

// Same behavior for input and output pins: drag to wire, or tap to select
function setupPin(pin) {
    pin.addEventListener("pointerdown", (e) => {
        e.stopPropagation();            // don't move the gate
        if (e.button !== 0) return;     // main button / finger only
        startWireDrag(pin);
    });

    pin.addEventListener("click", () => {
        handlePinClick(pin);
    });
}

function addInputPins(gate) {
    const box = document.createElement("div");
    box.classList.add("inputs");
    gate.el.appendChild(box);

    for (let i = 0; i < gate.inputs.length; i++) {
        const pin = document.createElement("div");
        pin.classList.add("pin", "input");
        pin.dataset.index = i;
        box.appendChild(pin);
        setupPin(pin);
    }
}

function addOutputPin(gate) {
    const pin = document.createElement("div");
    pin.classList.add("pin", "output");
    gate.el.appendChild(pin);
    setupPin(pin);
}

// Called when a gate is pressed and released without really moving
function handleGateClick(el) {
    const gate = findGate(Number(el.dataset.id));
    if (gate === undefined) return; // it was deleted in the meantime
    if (gate.type === "Switch") {
        gate.output = !gate.output;
        simulate();
    }
}

function removeGate(gate) {
    const index = gates.indexOf(gate);
    if (index === -1) return; // already removed (right-click and long press can both fire)

    // Copy the list first: removing while looping over the same array skips items
    const connected = wires.filter((w) => w.fromId === gate.id || w.toId === gate.id);
    for (const wire of connected) {
        removeWire(wire);
    }

    if (selectedPin !== null && selectedPin.gate === gate) {
        clearSelection();
    }
    if (draggedEl === gate.el) {
        draggedEl = null; // stop dragging a gate that no longer exists
    }

    gate.el.remove();
    gates.splice(index, 1);
}


// ================================
// Dragging gates around
// ================================

function startDrag(el, e) {
    draggedEl = el;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    const rect = el.getBoundingClientRect();
    offsetX = (e.clientX - rect.left) / zoom;
    offsetY = (e.clientY - rect.top) / zoom;
}

function moveDrag(e) {
    const pos = getWorkspacePosition(e.clientX, e.clientY);
    draggedEl.style.left = pos.x - offsetX + "px";
    draggedEl.style.top = pos.y - offsetY + "px";
    updateAllWires();
}

function endDrag(e) {
    // Barely moved → it was a tap/click, not a drag
    if (distance(dragStartX, dragStartY, e.clientX, e.clientY) < CLICK_DISTANCE) {
        handleGateClick(draggedEl);
    }
    draggedEl = null;
}


// ================================
// Pulling gates out of the toolbar
// ================================

function startToolDrag(tool, e) {
    toolDrag = {
        type: tool.dataset.type,
        startX: e.clientX,
        startY: e.clientY,
        ghost: null
    };
}

function moveToolDrag(e) {
    // Only show the ghost once the pointer has really moved
    if (toolDrag.ghost === null) {
        if (distance(toolDrag.startX, toolDrag.startY, e.clientX, e.clientY) < CLICK_DISTANCE) return;
        const ghost = document.createElement("div");
        ghost.classList.add("tool", "ghost");
        ghost.textContent = toolDrag.type;
        document.body.appendChild(ghost);
        toolDrag.ghost = ghost;
    }
    toolDrag.ghost.style.left = e.clientX + "px";
    toolDrag.ghost.style.top = e.clientY + "px";
}

function endToolDrag(e) {
    if (toolDrag.ghost === null) {
        // Just a tap on the tool → drop the gate in the middle of the screen,
        // shifted a bit each time so new gates don't land exactly on top of each other
        const shift = (gates.length % 6) * 20;
        const center = getWorkspacePosition(
            window.innerWidth / 2 + shift,
            (window.innerHeight - toolbar.offsetHeight) / 2 + shift
        );
        createGate(toolDrag.type, center.x, center.y);
    } else {
        toolDrag.ghost.remove();
        // Only place it if it was let go over the workspace, not back on the toolbar
        const target = elementUnder(e);
        if (target !== null && !toolbar.contains(target)) {
            const pos = getWorkspacePosition(e.clientX, e.clientY);
            createGate(toolDrag.type, pos.x, pos.y);
        }
    }
    toolDrag = null;
}

function cancelToolDrag() {
    if (toolDrag !== null && toolDrag.ghost !== null) {
        toolDrag.ghost.remove();
    }
    toolDrag = null;
}

for (const tool of tools) {
    tool.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        startToolDrag(tool, e);
    });
}

// Scrolling the mouse wheel over the tool list scrolls it sideways
toolbox.addEventListener("wheel", (e) => {
    if (e.deltaY === 0) return;   // already a sideways scroll (trackpad), let it happen
    e.preventDefault();           // don't scroll the page
    toolbox.scrollLeft += e.deltaY;
}, { passive: false });           // needed so preventDefault is allowed here

clearBtn.addEventListener("click", () => {
    deleteAll();
    clearBtn.blur(); // un-focus the button, or pressing Space/Enter later would click it again
});


// ================================
// Pointer events for the whole page
// (pointer events work the same for mouse, finger and pen)
// ================================

document.addEventListener("pointermove", (e) => {
    // Fingers dragging empty space move the camera, nothing else
    if (activePointers.has(e.pointerId)) {
        moveCameraPointer(e);
        return;
    }

    // A finger that moves isn't a long press anymore
    if (longPress !== null && distance(longPress.x, longPress.y, e.clientX, e.clientY) > CLICK_DISTANCE) {
        cancelLongPress();
    }

    if (toolDrag !== null) moveToolDrag(e);
    else if (wireDrag !== null) moveWireDrag(e);
    else if (draggedEl !== null) moveDrag(e);
});

document.addEventListener("pointerup", (e) => {
    if (activePointers.has(e.pointerId)) {
        endCameraPointer(e);
        return;
    }
    cancelLongPress();
    if (toolDrag !== null) endToolDrag(e);
    if (wireDrag !== null) endWireDrag(e);
    if (draggedEl !== null) endDrag(e);
});

// The browser took over the gesture (e.g. scrolling the toolbar) → drop whatever we were doing
document.addEventListener("pointercancel", (e) => {
    if (activePointers.has(e.pointerId)) endCameraPointer(e);
    cancelLongPress();
    cancelToolDrag();
    if (wireDrag !== null) {
        wireDrag.line.remove();
        wireDrag = null;
    }
    draggedEl = null;
});

// Pressing on empty space: unselect the selected pin, and start moving the camera
workspace.addEventListener("pointerdown", (e) => {
    if (e.target !== workspace && e.target !== world) return; // pressed a gate, pin or wire
    clearSelection();
    startCameraPointer(e);
});

// No browser menu on right-click or long press anywhere in the app
document.addEventListener("contextmenu", (e) => {
    e.preventDefault();
});