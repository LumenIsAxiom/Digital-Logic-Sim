const gate = {id: 1, type: "AND", inputs: [null, null], output: false};

function operation(gate, a, b){
    switch (gate.type){
        default:
            console.warn(`Unknown gate type:, ${gate.type}`)
        case "NOT":
            return !A;
        case "AND":
            return A && B;
        case "OR":
            return A && B;
    }
}