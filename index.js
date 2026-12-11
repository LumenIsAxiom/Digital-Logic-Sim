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


// ================================
// Page elements
// ================================

const workspace = document.querySelector("#workspace");
const wireLayer = document.querySelector("#wire-layer");
const tools = document.querySelectorAll(".tool");
const toolbar = document.querySelector("#toolbar");


// ================================
// State
// ================================

const gates = [];
const wires = [];
let nextId = 1;

let selectedPin = null; // the pin clicked first when wiring (see getPinInfo for its shape)
let wireDrag = null;    // { from, line } while dragging a new wire out of a pin
let draggedEl = null;   // the gate element being moved (null = none)
let offsetX = 0;        // where inside the gate it was grabbed
let offsetY = 0;
let dragStartX = 0;     // where the mouse was pressed (to tell a click from a drag)
let dragStartY = 0;

const CLICK_DISTANCE = 4; // moving less than this many pixels counts as a click, not a drag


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
        x: clientX - rect.left,
        y: clientY - rect.top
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
    setLine(wire.line, getPinCenter(wire.from), getPinCenter(wire.to));
}

function updateAllWires() {
    for (const wire of wires) {
        updateWire(wire);
    }
}


// ================================
// Selecting a pin (click to wire)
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

    // Clicked the selected pin again → unselect it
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
    // Let go on the same pin → it was just a click, handlePinClick deals with it.
    const target = e.target;
    if (target.classList.contains("pin") && target !== wireDrag.from.pin) {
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

    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("stroke-width", WIRE_WIDTH);
    wireLayer.appendChild(line);

    const wire = {
        from: fromPin,
        to: toPin,
        line: line,
        fromId: fromGate.id,
        toId: toGate.id,
        toIndex: toIndex
    };
    wires.push(wire);

    line.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        removeWire(wire);
        simulate();
    });

    updateWire(wire);
}

function removeWire(wire) {
    wire.line.remove();
    wires.splice(wires.indexOf(wire), 1);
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
    el.style.left = x + "px";
    el.style.top = y + "px";
    gate.el = el;

    addInputPins(gate);
    if (type !== "Bulb") addOutputPin(gate);

    el.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return; // left button only (right-click deletes)
        startDrag(el, e);
    });

    el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        removeGate(gate);
        simulate();
    });

    workspace.appendChild(el);
    simulate();
}

// Same behavior for input and output pins: drag to wire, or click to select
function setupPin(pin) {
    pin.addEventListener("mousedown", (e) => {
        e.stopPropagation();            // don't move the gate
        if (e.button !== 0) return;     // left button only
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
    if (gate.type === "Switch") {
        gate.output = !gate.output;
        simulate();
    }
}

function removeGate(gate) {
    // Copy the list first: removing while looping over the same array skips items
    const connected = wires.filter((w) => w.fromId === gate.id || w.toId === gate.id);
    for (const wire of connected) {
        removeWire(wire);
    }

    if (selectedPin !== null && selectedPin.gate === gate) {
        clearSelection();
    }

    gate.el.remove();
    gates.splice(gates.indexOf(gate), 1);
}


// ================================
// Dragging gates around
// ================================

function startDrag(el, e) {
    draggedEl = el;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    const rect = el.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
}

document.addEventListener("mousemove", (e) => {
    if (wireDrag !== null) {
        moveWireDrag(e);
        return;
    }

    if (draggedEl === null) return;
    const pos = getWorkspacePosition(e.clientX, e.clientY);
    draggedEl.style.left = pos.x - offsetX + "px";
    draggedEl.style.top = pos.y - offsetY + "px";
    updateAllWires();
});

document.addEventListener("mouseup", (e) => {
    if (wireDrag !== null) {
        endWireDrag(e);
    }

    if (draggedEl !== null) {
        // Barely moved → it was a click, not a drag
        const distance = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
        if (distance < CLICK_DISTANCE) {
            handleGateClick(draggedEl);
        }
    }
    draggedEl = null;
});


// ================================
// Toolbar → workspace
// ================================

for (const tool of tools) {
    tool.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", tool.dataset.type);
    });
}

// Scrolling the mouse wheel over the toolbar scrolls it sideways
toolbar.addEventListener("wheel", (e) => {
    if (e.deltaY === 0) return;   // already a sideways scroll (trackpad), let it happen
    e.preventDefault();           // don't scroll the page
    toolbar.scrollLeft += e.deltaY;
}, { passive: false });           // needed so preventDefault is allowed here

workspace.addEventListener("dragover", (e) => {
    e.preventDefault(); // allows dropping
});

workspace.addEventListener("drop", (e) => {
    e.preventDefault();
    const type = e.dataTransfer.getData("text/plain");
    if (!(type in INPUT_COUNTS)) return; // ignore random dragged text
    const pos = getWorkspacePosition(e.clientX, e.clientY);
    createGate(type, pos.x, pos.y);
});