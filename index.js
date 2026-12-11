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
    };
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
    el.classList.add("gate");
    el.textContent = type;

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
            line.setAttribute("stroke", "white");
            line.setAttribute("stroke-width", 3);
            wireLayer.appendChild(line);
            const wire = { from: selectedOutput.pin, to: input, line: line };
            wires.push(wire);
            updateWire(wire);

            selectedOutput.pin.classList.remove("selected");
            selectedOutput = null;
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
            if (selectedOutput !== null) { selectedOutput.pin.classList.remove("selected"); } // old one off
            selectedOutput = { gateId: newGate.id, pin: output };                             // save new
            output.classList.add("selected");                                                 // new one on
        });
        ;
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
            el.classList.toggle("on");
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