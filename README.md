# Pokémon Arena! (Web Edition)

## Project Overview
Pokémon Arena! is a digitized, web-based adaptation of the physical head-to-head tabletop battle game. Players select a Pokémon (Charizard, Gengar, Pikachu, or Umbreon) and use custom decks to strategically reduce their opponent's HP to $0$.

This project acts as a full-stack web application with an autonomous AI opponent. It utilizes a robust Node.js/JavaScript backend to calculate all game states, rules, and combat math, while a React/Tailwind frontend serves as the digital playmat.

## Architecture
*   **Backend (Node.js/JavaScript):** An object-oriented state engine that strictly enforces the game's rules, turn phases, resource management (EP/AP), and combat mathematics.
*   **Frontend (React & Tailwind CSS):** A responsive UI displaying the player's mat, hand, stats, active cards, and resources. 
*   **AI Opponent:** An LLM agent (OpenRouter, default `nvidia/nemotron-3.5-lightning:free`) receives the current game state plus the engine's list of legal moves as JSON and returns one of them as a JSON action. The engine re-validates every answer; on any failure an offline random bot plays instead. The API key stays on the server (`/api/opponent`); see `.env.example` and `CLAUDE.md`.
*   **Dynamic Narrative:** The LLM agent will also provide real-time, in-character commentary based on the combat logs and status effects.

## Development Workflow (Agentic Implementation)
This project is built using an AI coding agent pipeline (e.g., Google Antigravity). 
1.  **State Engine First:** The agent will first read `SPECS.md` and generate JavaScript unit tests (e.g., using `Jest`) for the core combat calculator, turn phases, and resource limits.
2.  **Logic Implementation:** Once tests are established, the agent will build the JavaScript classes and objects (`Pokemon`, `Card`, `GameState`) to satisfy the tests.
3.  **Frontend Generation:** The agent will scaffold React components that map to the JavaScript game state.
4.  **AI Integration:** Finally, the API bindings will be connected to allow the AI to parse the state and make decisions.

## Setup Instructions
*(To be populated by the agent during scaffolding)*