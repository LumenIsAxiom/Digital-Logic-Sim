const gates = [];
const workspace = document.querySelector("#workspace");
const tools = document.querySelectorAll(".tool");
const wireLayer = document.querySelector("#wire-layer");
let nextId = 1;
let draggedEl = null
let offsetX = 0
let offsetY = 0

const INPUT_COUNTS = {
    AND: 2,
    OR: 2,
    NOT: 1,
    Switch: 0,
    Bulb: 1
};

const wires = [];
let selectedOutput = null;

function operation(gate, a, b) {
    switch (gate.type) {
        default:
            console.warn(`Unknown gate type:, ${gate.type}`);
            return false;
        case "NOT":
            return !a;
        case "AND":
            return a && b;
        case "OR":
            return a || b;
        case "Bulb":
            return a
    };
}

function findGate(id){
    return gates.find((gate) => gate.id === id);
}

function getInputValue(gate, index){
    const sourceId = gate.inputs[index];
    if (sourceId == null){return false};
    return findGate(sourceId).output;
}

function removeWire(wire){
    const index = wires.indexOf(wire)
    wire.line.remove();
    wires.splice(index, 1);
    findGate(wire.toId).inputs[wire.toIndex] = null;
}
function removeGate(gate) {
    const connected = wires.filter((w) => w.fromId === gate.id || w.toId === gate.id);
    for (const wire of connected) {
        removeWire(wire);
    }
    gate.el.remove();
    const index = gates.indexOf(gate);

    gates.splice(index, 1);

    if (selectedOutput !== null && selectedOutput.gateId === gate.id){
        selectedOutput = null;
    }
}


function render() {
    // wires
    for (const wire of wires) {
        const source = findGate(wire.fromId);
        const color = source.output ? "rgb(235, 60, 60)" : "rgb(20, 20, 20)";
        wire.line.setAttribute("stroke", color);     
    }

    // gates
    for (const gate of gates) {
        gate.el.classList.toggle("on", gate.output);
    }
}

function simulate(){
    for (let pass = 0; pass < gates.length; pass++) {      // loop 1 (outer)
        for (const gate of gates) {                          // loop 2 (inner)
            if (gate.type === "Switch") continue;
            const a = getInputValue(gate, 0);
            const b = getInputValue(gate, 1);
            gate.output = operation(gate, a, b);
        }
    }
    render();
}

function getPinCenter(pin) {
    const pinRect = pin.getBoundingClientRect();
    const wsRect = workspace.getBoundingClientRect();
    return {
        x: pinRect.left + pinRect.width / 2 - wsRect.left,
        y: pinRect.top + pinRect.height / 2 - wsRect.top,
    };
}
function updateWire(wire) {
    const start = getPinCenter(wire.from);
    const end = getPinCenter(wire.to);
    wire.line.setAttribute("x1", start.x);
    wire.line.setAttribute("y1", start.y);
    wire.line.setAttribute("x2", end.x);
    wire.line.setAttribute("y2", end.y);
}


// Placement logic

for (const tool of tools) {
    tool.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", tool.dataset.type);
    });
}

workspace.addEventListener("dragover", (e) => {
    e.preventDefault();
});

workspace.addEventListener("drop", (e) => {
    e.preventDefault();
    const type = e.dataTransfer.getData("text/plain");
    const rect = workspace.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (!(type in INPUT_COUNTS)) return;
    const inputCount = INPUT_COUNTS[type];
    const newGate = {
        id: nextId,
        type: type,
        inputs: new Array(inputCount).fill(null),
        output: false
    };
    gates.push(newGate);

    const el = document.createElement("div");
    newGate.el = el;
    el.classList.add("gate", type);
    el.textContent = type;

    el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        removeGate(newGate);
        simulate();
    });

    const inputsBox = document.createElement("div");
    inputsBox.classList.add("inputs");
    el.appendChild(inputsBox);


    for (let i = 0; i < inputCount; i++) {
        const input = document.createElement("div");
        input.classList.add("input", "pin");
        input.dataset.index = i;
        inputsBox.appendChild(input);

        input.addEventListener("mousedown", (e) => {
            e.stopPropagation();
        });

        input.addEventListener("click", (e) => {
            if (selectedOutput === null) { return; }
            if (selectedOutput.gateId === newGate.id) { return; }
            newGate.inputs[i] = selectedOutput.gateId;

            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("stroke-width", 5);
            line.addEventListener("contextmenu", (e) => {
                e.preventDefault();
                removeWire(wire);
                simulate();
            });
            wireLayer.appendChild(line);
            const wire = { from: selectedOutput.pin, to: input, line: line,
                           fromId: selectedOutput.gateId, toId: newGate.id, toIndex: i };
            const oldIndex = wires.findIndex((w) => w.to === input);
            if (oldIndex !== -1) {
                wires[oldIndex].line.remove();
                wires.splice(oldIndex, 1);
            }
            wires.push(wire);
            updateWire(wire);

            selectedOutput.pin.classList.remove("selected");
            selectedOutput = null;
            simulate();
        });
    }

    if (type !== "Bulb") {
        const output = document.createElement("div");
        output.classList.add("pin", "output");
        el.appendChild(output)
        output.addEventListener("mousedown", (e) => {
            e.stopPropagation();
        });

        output.addEventListener("click", () => {
            if (selectedOutput !== null) { selectedOutput.pin.classList.remove("selected"); }
            selectedOutput = { gateId: newGate.id, pin: output };
            output.classList.add("selected");
        });
    }

    if (type === "Switch") {
        const toggle = document.createElement("div")
        toggle.classList.add("toggle")
        el.appendChild(toggle)

        toggle.addEventListener("mousedown", (e) => {
            e.stopPropagation()
        });
        toggle.addEventListener("click", (e) => {
            newGate.output = !newGate.output;
            simulate();
        });
    }

    el.dataset.id = nextId;
    el.style.left = x + "px";
    el.style.top = y + "px";
    workspace.appendChild(el);

    nextId++;

    el.addEventListener("mousedown", (e) => {
        draggedEl = el;
        const elRect = el.getBoundingClientRect();
        offsetX = e.clientX - elRect.left;
        offsetY = e.clientY - elRect.top;
    });
    simulate();
});



// Movement Logic

document.addEventListener("mousemove", (e) => {
    if (draggedEl === null) return;
    const rect = workspace.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    draggedEl.style.left = x - offsetX + "px";
    draggedEl.style.top = y - offsetY + "px";
    for (const wire of wires) { updateWire(wire) };
});

document.addEventListener("mouseup", () => { draggedEl = null });