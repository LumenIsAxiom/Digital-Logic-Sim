# Digital Logic Sim

A real-time logic gate simulator that runs in the browser. Drag gates onto the board, wire them together, flip switches and watch the signal travel through your circuit.

Inspired by [Sebastian Lague's Digital Logic Sim](https://github.com/SebLague/Digital-Logic-Sim).

**▶ [Try it live](https://lumenisaxiom.github.io/Digital-Logic-Sim/)**

<img width="960" height="411" alt="banner" src="https://github.com/user-attachments/assets/ca963bbe-94ba-4bc8-815d-31cf73e7fced" />

## Features

- Drag and drop gates from a scrollable toolbar
- 8 gate types plus switches and bulbs
- Wires turn red when they carry a signal, dark when they don't
- The circuit updates instantly when you flip a switch or change a wire
- Move gates around freely, and their wires follow

## Controls

| Action | How |
|---|---|
| Add a gate | Drag it from the toolbar onto the board |
| Move a gate | Click and drag it |
| Connect a wire | Drag from one pin to another, or click an output then an input (either order) |
| Rewire an input | Connect a new wire to it, and the old one is replaced |
| Toggle a switch | Click it |
| Delete a gate or wire | Right-click it |
| Zoom/Dezoom | Scrool/Pinch |
| Pan | WASD/Finger scroll |

## Gates

| Gate | Output is ON when... |
|---|---|
| NOT | the input is OFF |
| AND | both inputs are ON |
| OR | at least one input is ON |
| XOR | exactly one input is ON |
| NAND | not both inputs are ON |
| NOR | both inputs are OFF |
| XNOR | both inputs are the same |

## How it works

- Every gate exists twice: as a **data object** (type, inputs, output) used by the logic, and as a **div** on the page. They're linked by an id.
- Each input stores the id of the gate wired into it.
- `simulate()` goes through every gate, reads its inputs and calculates its output. It runs once per gate so the signal has time to travel through the whole circuit, then `render()` updates the colors.
- Wires are drawn as lines on an SVG layer under the gates and are redrawn whenever a gate moves.

## Built with

Plain HTML, CSS and JavaScript. No frameworks, no libraries.

## What I learned

- Working with the DOM: creating elements, events, drag and drop
- Mouse events and positions (`getBoundingClientRect`, click vs drag)
- Drawing with SVG
- Keeping data and visuals in sync
- Debugging with `console.log` and the browser dev tools

## AI assistance

I wrote the core of this project myself (placing and moving gates, pins, wiring, the simulation, deleting) with an AI tutor explaining concepts and reviewing my code. The AI also:

- reorganised and tidied the code structure
- designed the visual style
- mobile support
