// ─── Config ──────────────────────────────────────────────────

const GATE_TYPES = {
    AND:    { inputs: 2, logic: (a, b) => a && b },
    OR:     { inputs: 2, logic: (a, b) => a || b },
    NOT:    { inputs: 1, logic: (a) => !a },
    XOR:    { inputs: 2, logic: (a, b) => a !== b },
    NAND:   { inputs: 2, logic: (a, b) => !(a && b) },
    NOR:    { inputs: 2, logic: (a, b) => !(a || b) },
    XNOR:   { inputs: 2, logic: (a, b) => a === b },
    Switch: { inputs: 0, logic: null },
    Bulb:   { inputs: 1, logic: (a) => a, hasOutput: false },
};

const WIRE_COLOR = { on: "rgb(235, 60, 60)", off: "rgb(20, 20, 20)" };
const WIRE_WIDTH = 5;
const SVG_NS = "http://www.w3.org/2000/svg";

const TAP_TOLERANCE_PX = 6;
const LONG_PRESS_MS = 500;

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;
const ZOOM_STEP = 1.1;
const GRID_SIZE = 25;
const PAN_SPEED = 8;
const PAN_KEYS = { w: [0, 1], s: [0, -1], a: [1, 0], d: [-1, 0] };


// ─── Page elements ───────────────────────────────────────────

const workspace = document.querySelector("#workspace");
const world = document.querySelector("#world");
const wireLayer = document.querySelector("#wire-layer");
const toolbar = document.querySelector("#toolbar");
const toolList = document.querySelector("#tools");
const toolButtons = document.querySelectorAll(".tool");
const clearButton = document.querySelector("#clear-btn");


// ─── State ───────────────────────────────────────────────────

const gates = [];
const wires = [];
const pinOf = new WeakMap(); // pin element → pin

const camera = { x: 0, y: 0, zoom: 1 };
const keysDown = new Set();
const panPointers = new Map(); // pointerId → { x, y }
let pinch = null;

let drag = null; // { kind: "gate" | "wire" | "tool", ... }
let selectedPin = null;
let longPress = null;


// ─── Small helpers ───────────────────────────────────────────

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const pointerPos = (e) => ({ x: e.clientX, y: e.clientY });
const isTap = (start, e) => distance(start, pointerPos(e)) < TAP_TOLERANCE_PX;

// On touch screens e.target stays on the element the finger first pressed,
// so on release we ask the page what is really under the pointer.
function pinUnder(e) {
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
        if (pinOf.has(el)) return pinOf.get(el);
    }
    return null;
}


// ─── Camera ──────────────────────────────────────────────────

function applyCamera() {
    world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
    workspace.style.backgroundSize = `${GRID_SIZE * camera.zoom}px ${GRID_SIZE * camera.zoom}px`;
    workspace.style.backgroundPosition = `${camera.x}px ${camera.y}px`;
}

function screenToWorld({ x, y }) {
    const rect = workspace.getBoundingClientRect();
    return {
        x: (x - rect.left - camera.x) / camera.zoom,
        y: (y - rect.top - camera.y) / camera.zoom,
    };
}

// Changes the zoom while keeping worldPoint under screenPoint
function zoomAround(worldPoint, screenPoint, zoom) {
    const rect = workspace.getBoundingClientRect();
    camera.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    camera.x = screenPoint.x - rect.left - worldPoint.x * camera.zoom;
    camera.y = screenPoint.y - rect.top - worldPoint.y * camera.zoom;
    applyCamera();
}

function panBy(dx, dy) {
    camera.x += dx;
    camera.y += dy;
    applyCamera();
}

function keyboardPanLoop() {
    for (const [key, [dx, dy]] of Object.entries(PAN_KEYS)) {
        if (keysDown.has(key)) {
            camera.x += dx * PAN_SPEED;
            camera.y += dy * PAN_SPEED;
        }
    }
    applyCamera();
    requestAnimationFrame(keyboardPanLoop);
}

function onWheelZoom(e) {
    e.preventDefault();
    const screenPoint = pointerPos(e);
    const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
    zoomAround(screenToWorld(screenPoint), screenPoint, camera.zoom * factor);
}


// ─── Panning and pinching (mouse and touch) ──────────────────

function startPanPointer(e) {
    panPointers.set(e.pointerId, pointerPos(e));
    workspace.classList.add("panning");
    if (panPointers.size === 2) startPinch();
}

function movePanPointer(e) {
    const previous = panPointers.get(e.pointerId);
    const current = pointerPos(e);
    panPointers.set(e.pointerId, current);

    if (panPointers.size === 1) {
        panBy(current.x - previous.x, current.y - previous.y);
    } else if (panPointers.size === 2) {
        updatePinch();
    }
}

function endPanPointer(e) {
    panPointers.delete(e.pointerId);
    if (panPointers.size < 2) pinch = null;
    if (panPointers.size === 0) workspace.classList.remove("panning");
}

function fingerSpread() {
    const [a, b] = panPointers.values();
    return {
        center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        spread: distance(a, b),
    };
}

function startPinch() {
    const { center, spread } = fingerSpread();
    pinch = { startSpread: spread, startZoom: camera.zoom, anchor: screenToWorld(center) };
}

function updatePinch() {
    const { center, spread } = fingerSpread();
    zoomAround(pinch.anchor, center, pinch.startZoom * (spread / pinch.startSpread));
}


// ─── Simulation ──────────────────────────────────────────────

function simulate() {
    // One pass per gate gives a signal time to cross the longest chain
    for (let pass = 0; pass < gates.length; pass++) {
        for (const gate of gates) {
            const { logic } = GATE_TYPES[gate.type];
            if (!logic) continue;
            const inputValues = gate.inputs.map((source) => source?.output ?? false);
            gate.output = logic(...inputValues);
        }
    }
    render();
}

function render() {
    for (const wire of wires) {
        wire.line.setAttribute("stroke", wire.from.gate.output ? WIRE_COLOR.on : WIRE_COLOR.off);
    }
    for (const gate of gates) {
        gate.el.classList.toggle("on", gate.output);
    }
}


// ─── Gates ───────────────────────────────────────────────────

function createGate(type, center) {
    const { inputs, hasOutput = true } = GATE_TYPES[type];
    const gate = {
        type,
        inputs: new Array(inputs).fill(null), // source gate per input, or null
        output: false,
        el: document.createElement("div"),
    };
    gates.push(gate);

    gate.el.classList.add("gate", type);
    gate.el.textContent = type;
    addPins(gate, inputs, hasOutput);

    gate.el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        startGateDrag(gate, e);
        startLongPress(e, () => deleteGate(gate));
    });
    gate.el.addEventListener("contextmenu", () => deleteGate(gate));

    world.appendChild(gate.el);
    gate.el.style.left = `${center.x - gate.el.offsetWidth / 2}px`;
    gate.el.style.top = `${center.y - gate.el.offsetHeight / 2}px`;

    simulate();
    return gate;
}

function addPins(gate, inputCount, hasOutput) {
    const inputBox = document.createElement("div");
    inputBox.classList.add("inputs");
    gate.el.appendChild(inputBox);

    for (let index = 0; index < inputCount; index++) {
        addPin(gate, "input", index, inputBox);
    }
    if (hasOutput) {
        addPin(gate, "output", 0, gate.el);
    }
}

function addPin(gate, kind, index, parent) {
    const el = document.createElement("div");
    el.classList.add("pin", kind);
    parent.appendChild(el);

    const pin = { el, gate, kind, index };
    pinOf.set(el, pin);

    el.addEventListener("pointerdown", (e) => {
        e.stopPropagation(); // pressing a pin shouldn't also move its gate
        if (e.button === 0) startWireDrag(pin);
    });
    el.addEventListener("click", () => handlePinClick(pin));
}

function toggleSwitch(gate) {
    if (gate.type !== "Switch" || !gates.includes(gate)) return;
    gate.output = !gate.output;
    simulate();
}

function deleteGate(gate) {
    removeGate(gate);
    simulate();
}

function removeGate(gate) {
    if (!gates.includes(gate)) return; // right-click and long press can both fire

    wires.filter((w) => w.from.gate === gate || w.to.gate === gate).forEach(removeWire);
    if (selectedPin?.gate === gate) clearSelection();
    if (drag?.gate === gate) drag = null;

    gate.el.remove();
    gates.splice(gates.indexOf(gate), 1);
}

function clearWorkspace() {
    if (!confirm("Delete everything?")) return;
    [...gates].forEach(removeGate);
    simulate();
}


// ─── Wires ───────────────────────────────────────────────────

function pinCenter(pin) {
    const rect = pin.el.getBoundingClientRect();
    return screenToWorld({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
}

function createSvgLine(className) {
    const line = document.createElementNS(SVG_NS, "line");
    line.classList.add(className);
    wireLayer.appendChild(line);
    return line;
}

function setLine(line, start, end) {
    line.setAttribute("x1", start.x);
    line.setAttribute("y1", start.y);
    line.setAttribute("x2", end.x);
    line.setAttribute("y2", end.y);
}

// Works whichever pin was picked first. Returns true if a wire was made.
function tryConnect(a, b) {
    if (a.kind === b.kind || a.gate === b.gate) return false;
    const [output, input] = a.kind === "output" ? [a, b] : [b, a];
    connect(output, input);
    return true;
}

function connect(output, input) {
    const existing = wires.find((w) => w.to === input);
    if (existing) removeWire(existing); // an input takes only one wire

    input.gate.inputs[input.index] = output.gate;

    const line = createSvgLine("wire");
    line.setAttribute("stroke-width", WIRE_WIDTH);
    const hitArea = createSvgLine("wire-hit"); // wide and invisible, easy to hit with a finger

    const wire = { from: output, to: input, line, hitArea };
    wires.push(wire);

    const deleteWire = () => {
        removeWire(wire);
        simulate();
    };
    hitArea.addEventListener("contextmenu", deleteWire);
    hitArea.addEventListener("pointerdown", (e) => startLongPress(e, deleteWire));

    positionWire(wire);
}

function removeWire(wire) {
    if (!wires.includes(wire)) return;
    wire.line.remove();
    wire.hitArea.remove();
    wires.splice(wires.indexOf(wire), 1);
    wire.to.gate.inputs[wire.to.index] = null;
}

function positionWire(wire) {
    const start = pinCenter(wire.from);
    const end = pinCenter(wire.to);
    setLine(wire.line, start, end);
    setLine(wire.hitArea, start, end);
}


// ─── Tap-to-wire selection ───────────────────────────────────

function selectPin(pin) {
    clearSelection();
    selectedPin = pin;
    pin.el.classList.add("selected");
}

function clearSelection() {
    selectedPin?.el.classList.remove("selected");
    selectedPin = null;
}

function handlePinClick(pin) {
    if (selectedPin === null) {
        selectPin(pin);
    } else if (selectedPin === pin) {
        clearSelection();
    } else if (tryConnect(selectedPin, pin)) {
        clearSelection();
        simulate();
    } else {
        selectPin(pin);
    }
}


// ─── Dragging ────────────────────────────────────────────────

function startGateDrag(gate, e) {
    const rect = gate.el.getBoundingClientRect();
    drag = {
        kind: "gate",
        gate,
        start: pointerPos(e),
        grabOffset: {
            x: (e.clientX - rect.left) / camera.zoom,
            y: (e.clientY - rect.top) / camera.zoom,
        },
    };
}

function moveGateDrag(e) {
    const pos = screenToWorld(pointerPos(e));
    drag.gate.el.style.left = `${pos.x - drag.grabOffset.x}px`;
    drag.gate.el.style.top = `${pos.y - drag.grabOffset.y}px`;
    wires.forEach(positionWire);
}

function endGateDrag(e) {
    if (isTap(drag.start, e)) toggleSwitch(drag.gate);
}

function startWireDrag(pin) {
    const preview = createSvgLine("preview");
    const start = pinCenter(pin);
    setLine(preview, start, start);
    drag = { kind: "wire", from: pin, preview };
}

function moveWireDrag(e) {
    setLine(drag.preview, pinCenter(drag.from), screenToWorld(pointerPos(e)));
}

function endWireDrag(e) {
    drag.preview.remove();
    const target = pinUnder(e);
    // Released on the starting pin = a tap, which the pin's click handler takes care of
    if (target && target !== drag.from && tryConnect(drag.from, target)) {
        clearSelection();
        simulate();
    }
}

function startToolDrag(button, e) {
    drag = { kind: "tool", type: button.dataset.type, start: pointerPos(e), ghost: null };
}

function moveToolDrag(e) {
    if (!drag.ghost) {
        if (isTap(drag.start, e)) return;
        drag.ghost = document.createElement("div");
        drag.ghost.classList.add("tool", "ghost");
        drag.ghost.textContent = drag.type;
        document.body.appendChild(drag.ghost);
    }
    drag.ghost.style.left = `${e.clientX}px`;
    drag.ghost.style.top = `${e.clientY}px`;
}

function endToolDrag(e) {
    if (!drag.ghost) {
        createGate(drag.type, nextSpawnPoint());
        return;
    }
    drag.ghost.remove();
    const dropTarget = document.elementFromPoint(e.clientX, e.clientY);
    if (dropTarget && !toolbar.contains(dropTarget)) {
        createGate(drag.type, screenToWorld(pointerPos(e)));
    }
}

// Middle of the visible workspace, nudged so repeated taps don't stack gates
function nextSpawnPoint() {
    const nudge = (gates.length % 6) * 20;
    return screenToWorld({
        x: window.innerWidth / 2 + nudge,
        y: (window.innerHeight - toolbar.offsetHeight) / 2 + nudge,
    });
}

function cancelDrag() {
    if (drag?.kind === "tool") drag.ghost?.remove();
    if (drag?.kind === "wire") drag.preview.remove();
    drag = null;
}

const dragHandlers = {
    gate: { move: moveGateDrag, end: endGateDrag },
    wire: { move: moveWireDrag, end: endWireDrag },
    tool: { move: moveToolDrag, end: endToolDrag },
};


// ─── Long press (right-click for touch screens) ──────────────

function startLongPress(e, action) {
    if (e.pointerType === "mouse") return;
    cancelLongPress();
    longPress = {
        start: pointerPos(e),
        timer: setTimeout(() => {
            longPress = null;
            navigator.vibrate?.(30);
            action();
        }, LONG_PRESS_MS),
    };
}

function cancelLongPress() {
    if (longPress) clearTimeout(longPress.timer);
    longPress = null;
}


// ─── Event listeners ─────────────────────────────────────────

document.addEventListener("keydown", (e) => keysDown.add(e.key.toLowerCase()));
document.addEventListener("keyup", (e) => keysDown.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keysDown.clear());

workspace.addEventListener("wheel", onWheelZoom, { passive: false });

workspace.addEventListener("pointerdown", (e) => {
    const pressedEmptySpace = e.target === workspace || e.target === world;
    if (!pressedEmptySpace) return;
    clearSelection();
    startPanPointer(e);
});

for (const button of toolButtons) {
    button.addEventListener("pointerdown", (e) => {
        if (e.button === 0) startToolDrag(button, e);
    });
}

toolList.addEventListener("wheel", (e) => {
    if (e.deltaY === 0) return; // trackpad is already scrolling sideways
    e.preventDefault();
    toolList.scrollLeft += e.deltaY;
}, { passive: false });

clearButton.addEventListener("click", () => {
    clearWorkspace();
    clearButton.blur(); // otherwise Space/Enter would press it again
});

document.addEventListener("pointermove", (e) => {
    if (panPointers.has(e.pointerId)) {
        movePanPointer(e);
        return;
    }
    if (longPress && !isTap(longPress.start, e)) cancelLongPress();
    if (drag) dragHandlers[drag.kind].move(e);
});

document.addEventListener("pointerup", (e) => {
    if (panPointers.has(e.pointerId)) {
        endPanPointer(e);
        return;
    }
    cancelLongPress();
    if (drag) {
        dragHandlers[drag.kind].end(e);
        drag = null;
    }
});

document.addEventListener("pointercancel", (e) => {
    if (panPointers.has(e.pointerId)) endPanPointer(e);
    cancelLongPress();
    cancelDrag();
});

document.addEventListener("contextmenu", (e) => e.preventDefault());

requestAnimationFrame(keyboardPanLoop);