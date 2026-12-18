const express = require("express");
const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");
const path = require("path");

const app = express();
app.use(express.static(path.join(__dirname, "public")));
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
const rooms = new Map();
const clients = new Map();

function code6() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
function send(ws, obj) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}
function broadcast(room, obj, except = null) {
  for (const client of room.players.values()) if (client !== except) send(client, obj);
}
function removeClient(ws) {
  const info = clients.get(ws);
  if (!info) return;
  const room = rooms.get(info.code);
  if (room) {
    room.players.delete(info.id);
    broadcast(room, { type: "leave", id: info.id });
    if (room.players.size === 0) rooms.delete(info.code);
    else broadcast(room, { type: "count", count: room.players.size });
  }
  clients.delete(ws);
}

wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.type === "host") {
      if (clients.has(ws)) return;
      let code;
      do { code = code6(); } while (rooms.has(code));
      const id = Math.random().toString(36).slice(2, 11);
      const room = { players: new Map() };
      room.players.set(id, ws);
      rooms.set(code, room);
      clients.set(ws, { code, id, name: String(msg.name || "Player").slice(0, 20) });
      send(ws, { type: "hosted", code });
      return;
    }
    if (msg.type === "join") {
      if (clients.has(ws)) return;
      const code = String(msg.code || "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: "error", message: "Room not found. Check the code and try again." });
      if (room.players.size >= 12) return send(ws, { type: "error", message: "That room is full (12 players maximum)." });
      const id = Math.random().toString(36).slice(2, 11);
      clients.set(ws, { code, id, name: String(msg.name || "Player").slice(0, 20) });
      room.players.set(id, ws);
      const existing = [];
      for (const [otherId, otherWs] of room.players) {
        if (otherId !== id) {
          const otherInfo = clients.get(otherWs);
          if (otherInfo && otherInfo.latestState) existing.push({ ...otherInfo.latestState, id: otherId, name: otherInfo.name });
        }
      }
      send(ws, { type: "joined", code, count: room.players.size, players: existing });
      broadcast(room, { type: "player-joined", id, name: clients.get(ws).name }, ws);
      broadcast(room, { type: "count", count: room.players.size });
      return;
    }
    const info = clients.get(ws);
    if (!info) return;
    const room = rooms.get(info.code);
    if (!room) return;
    if (msg.type === "state") {
      const state = {
        type: "state", id: info.id, name: info.name,
        x: Number(msg.x) || 0, y: Number(msg.y) || 0, z: Number(msg.z) || 0,
        rotation: Number(msg.rotation) || 0,
        settings: msg.settings && typeof msg.settings === "object" ? msg.settings : {},
        inVehicle: !!msg.inVehicle
      };
      info.latestState = state;
      broadcast(room, state, ws);
    } else if (msg.type === "leave") {
      removeClient(ws);
      send(ws, { type: "left" });
    }
  });
  ws.on("close", () => removeClient(ws));
  ws.on("error", () => removeClient(ws));
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`VR-INATOR server listening on ${port}`));
