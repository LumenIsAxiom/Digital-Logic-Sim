// ================================
// Settings
// ================================

const INPUT_COUNTS = {
    AND: 2,
    OR: 2,
    NOT: 1,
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


// ================================
// State
// ================================

const gates = [];
const wires = [];
let nextId = 1;

let selectedOutput = null; // { gateId, pin } — the output pin clicked first when wiring
let draggedEl = null;      // the gate element being moved (null = none)
let offsetX = 0;           // where inside the gate it was grabbed
let offsetY = 0;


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

// Pressing on this element shouldn't start dragging the gate it's inside
function preventGateDrag(element) {
    element.addEventListener("mousedown", (e) => {
        e.stopPropagation();
    });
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

function updateWire(wire) {
    const start = getPinCenter(wire.from);
    const end = getPinCenter(wire.to);
    wire.line.setAttribute("x1", start.x);
    wire.line.setAttribute("y1", start.y);
    wire.line.setAttribute("x2", end.x);
    wire.line.setAttribute("y2", end.y);
}

function updateAllWires() {
    for (const wire of wires) {
        updateWire(wire);
    }
}


// ================================
// Selecting an output pin
// ================================

function selectOutput(gateId, pin) {
    clearSelection(); // un-highlight the old one first
    selectedOutput = { gateId: gateId, pin: pin };
    pin.classList.add("selected");
}

function clearSelection() {
    if (selectedOutput !== null) {
        selectedOutput.pin.classList.remove("selected");
    }
    selectedOutput = null;
}


// ================================
// Wires
// ================================

function connectWire(source, toGate, toIndex, toPin) {
    // An input can only have one wire, so remove the old one first
    const oldWire = wires.find((w) => w.to === toPin);
    if (oldWire !== undefined) {
        removeWire(oldWire);
    }

    toGate.inputs[toIndex] = source.gateId;

    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("stroke-width", WIRE_WIDTH);
    wireLayer.appendChild(line);

    const wire = {
        from: source.pin,
        to: toPin,
        line: line,
        fromId: source.gateId,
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
    if (type === "Switch") addToggle(gate);

    el.addEventListener("mousedown", (e) => {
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

function addInputPins(gate) {
    const box = document.createElement("div");
    box.classList.add("inputs");
    gate.el.appendChild(box);

    for (let i = 0; i < gate.inputs.length; i++) {
        const pin = document.createElement("div");
        pin.classList.add("pin", "input");
        pin.dataset.index = i;
        box.appendChild(pin);
        preventGateDrag(pin);

        pin.addEventListener("click", () => {
            if (selectedOutput === null) return;
            if (selectedOutput.gateId === gate.id) return; // no wiring a gate to itself
            connectWire(selectedOutput, gate, i, pin);
            clearSelection();
            simulate();
        });
    }
}

function addOutputPin(gate) {
    const pin = document.createElement("div");
    pin.classList.add("pin", "output");
    gate.el.appendChild(pin);
    preventGateDrag(pin);

    pin.addEventListener("click", () => {
        selectOutput(gate.id, pin);
    });
}

function addToggle(gate) {
    const toggle = document.createElement("div");
    toggle.classList.add("toggle");
    gate.el.appendChild(toggle);
    preventGateDrag(toggle);

    toggle.addEventListener("click", () => {
        gate.output = !gate.output;
        simulate();
    });
}

function removeGate(gate) {
    // Copy the list first: removing while looping over the same array skips items
    const connected = wires.filter((w) => w.fromId === gate.id || w.toId === gate.id);
    for (const wire of connected) {
        removeWire(wire);
    }

    if (selectedOutput !== null && selectedOutput.gateId === gate.id) {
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
    const rect = el.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
}

document.addEventListener("mousemove", (e) => {
    if (draggedEl === null) return;
    const pos = getWorkspacePosition(e.clientX, e.clientY);
    draggedEl.style.left = pos.x - offsetX + "px";
    draggedEl.style.top = pos.y - offsetY + "px";
    updateAllWires();
});

document.addEventListener("mouseup", () => {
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