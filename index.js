const gates = [];
const workspace = document.querySelector("#workspace");
const tools = document.querySelectorAll(".tool");
let nextId = 1;

function operation(gate, a, b) {
    switch (gate.type) {
        default:
            console.warn(`Unknown gate type:, ${gate.type}`)
            return false;
        case "NOT":
            return !a;
        case "AND":
            return a && b;
        case "OR":
            return a || b;
    }
}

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
    const newGate = {
        id: nextId,
        type: type,
        inputs: [null, null],
        output: false
    };
    gates.push(newGate);

    const el = document.createElement("div");
    el.classList.add("gate");
    el.textContent = type;
    el.dataset.id = nextId;
    el.style.left = x + "px";
    el.style.top = y + "px";
    workspace.appendChild(el);

    nextId++;
});

