# Hero Render Server

A backend rendering service responsible for generating AdventureQuest Worlds (AQW) character image renders on demand.

This service is designed to be used alongside the **Hero Char Bot (Discord client)** and provides a clean, isolated rendering pipeline using a mock renderer for demonstration and development purposes.

> ⚠️ This repository intentionally does **not** include proprietary or copyrighted game assets.  
> The production system uses a private Flash based renderer, while this repo provides a fully functional **mock renderer** for testing and demonstration.

---

## ✨ Features

- Frame based render pipeline
- Deterministic mock renderer (no copyrighted assets)
- GIF generation from frame sequences
- Stateless API design
- Dockerized for easy deployment
- Compatible with Discord bot render requests
- Designed for horizontal scaling

---

## 🏗 Architecture Overview

1. Discord Bot  
   → Handles user commands

2. Render Request API  
   → Validates & queues render jobs

3. Mock Render Engine  
   → Simulates rendering logic

4. Frame Generator  
   → Produces animation frames

5. GIF / Image Output  
   → Final rendered asset

---

## 🧰 Tech Stack

- **Runtime:** Deno
- **Language:** TypeScript
- **Rendering:** @gfx/canvas
- **Output:** GIF / Image frames
- **Containerization:** Docker
- **API Style:** HTTP-based render requests

---

## 📸 Example Output

Example render generated using mock settings:

![Render Preview](./assets/exampleGif.gif)

> The real production renderer uses a Flash based client that sends raw BMP image frames of character sets.  
> This mock renderer exists to demonstrate the pipeline safely and legally.

---

## 🚀 Running Locally

### Requirements

- Docker
- Docker Compose

### Start the server

```bash
docker compose up -d
```

Docker will automatically:

- Build the image
- Start the render service
- Expose the API

---

## ▶️ Send a Test Request

Once the server is running, you can send a test render request using the included RPC script.

This simulates how the Discord bot sends a render payload to the backend.

```bash
deno task run-rpc-test
```
