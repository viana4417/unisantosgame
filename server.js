const http = require("http");
const fs = require("fs/promises");
const path = require("path");
const { Server } = require("socket.io");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3080);
const MAX_ROOMS = 10;
const TICK_MS = 1000 / 30;
const PLAYER_RADIUS = 0.22;
const PLAYER_SPEED = 2.8;
const TURN_SPEED = 2.5;
const NEXTBOT_SPEED = 1.75;
const NEXTBOT_ALERT_SPEED = 2.65;
const NEXTBOT_KILL_DISTANCE = 0.55;

const rooms = new Map();
const sessions = new Map();

function makeMap() {
  const width = 28;
  const height = 28;
  const map = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => (x === 0 || y === 0 || x === width - 1 || y === height - 1 ? 1 : 0)),
  );

  for (let x = 2; x < width - 2; x++) {
    if (![4, 10, 17, 23].includes(x)) map[6][x] = 1;
    if (![6, 13, 20].includes(x)) map[12][x] = 1;
    if (![4, 11, 18, 23].includes(x)) map[18][x] = 1;
    if (![7, 14, 21].includes(x)) map[23][x] = 1;
  }

  for (let y = 2; y < height - 2; y++) {
    if (![5, 12, 19, 24].includes(y)) map[y][6] = 1;
    if (![3, 9, 15, 21].includes(y)) map[y][11] = 1;
    if (![6, 13, 19, 24].includes(y)) map[y][16] = 1;
    if (![4, 10, 17, 22].includes(y)) map[y][21] = 1;
  }

  for (let y = 3; y <= 9; y++) {
    map[y][3] = 1;
  }
  for (let x = 3; x <= 8; x++) {
    map[9][x] = 1;
  }

  for (let y = 14; y <= 20; y++) {
    map[y][9] = 1;
  }
  for (let x = 9; x <= 14; x++) {
    map[14][x] = 1;
  }

  for (let y = 8; y <= 14; y++) {
    map[y][19] = 1;
  }
  for (let x = 18; x <= 23; x++) {
    map[14][x] = 1;
  }

  for (let y = 19; y <= 24; y++) {
    map[y][24] = 1;
  }
  for (let x = 18; x <= 24; x++) {
    map[19][x] = 1;
  }

  map[5][6] = 0;
  map[12][6] = 0;
  map[18][6] = 0;
  map[23][6] = 0;
  map[6][11] = 0;
  map[12][11] = 0;
  map[18][11] = 0;
  map[23][11] = 0;
  map[6][16] = 0;
  map[12][16] = 0;
  map[18][16] = 0;
  map[23][16] = 0;
  map[6][21] = 0;
  map[12][21] = 0;
  map[18][21] = 0;
  map[23][21] = 0;

  map[3][3] = 0;
  map[3][4] = 0;
  map[3][5] = 0;
  map[4][3] = 0;
  map[4][4] = 0;
  map[4][5] = 0;
  map[5][3] = 0;
  map[5][4] = 0;
  map[24][24] = 0;
  map[24][23] = 0;
  map[24][22] = 0;
  map[23][24] = 0;
  map[23][23] = 0;
  map[23][22] = 0;
  map[22][24] = 0;
  map[22][23] = 0;

  map[3][24] = 0;
  map[4][24] = 0;
  map[3][23] = 0;
  map[24][3] = 0;
  map[23][3] = 0;
  map[24][4] = 0;

  return map;
}

const sharedMap = makeMap();

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".gif")) return "image/gif";
  return "application/octet-stream";
}

async function sendFile(res, filePath) {
  try {
    const body = await fs.readFile(filePath);
    res.writeHead(200, {
      "Content-Type": contentType(filePath),
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch {
    sendJson(res, 404, { error: "Arquivo nao encontrado." });
  }
}

function sanitize(value, fallback) {
  const text = String(value || "").trim().replace(/\s+/g, " ").slice(0, 22);
  return text || fallback;
}

function randomRoomId() {
  let id = "";
  do {
    id = Math.random().toString(36).slice(2, 6).toUpperCase();
  } while (rooms.has(id));
  return id;
}

function isWall(map, x, y) {
  const mapX = Math.floor(x);
  const mapY = Math.floor(y);
  if (mapX < 0 || mapY < 0 || mapY >= map.length || mapX >= map[0].length) return true;
  return map[mapY][mapX] === 1;
}

function canOccupy(map, x, y, radius = PLAYER_RADIUS) {
  const checks = [
    [x, y],
    [x + radius, y],
    [x - radius, y],
    [x, y + radius],
    [x, y - radius],
    [x + radius * 0.7, y + radius * 0.7],
    [x - radius * 0.7, y + radius * 0.7],
    [x + radius * 0.7, y - radius * 0.7],
    [x - radius * 0.7, y - radius * 0.7],
  ];

  return checks.every(([cx, cy]) => !isWall(map, cx, cy));
}

function hasLineOfSight(map, from, to, step = 0.12) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);

  if (distance < 0.001) {
    return true;
  }

  const steps = Math.max(1, Math.ceil(distance / step));

  for (let index = 1; index < steps; index += 1) {
    const t = index / steps;
    const x = from.x + dx * t;
    const y = from.y + dy * t;
    if (isWall(map, x, y)) {
      return false;
    }
  }

  return true;
}

function toCell(position) {
  return {
    x: Math.max(0, Math.floor(position.x)),
    y: Math.max(0, Math.floor(position.y)),
  };
}

function findNextbotPathTarget(map, enemy, players) {
  const height = map.length;
  const width = map[0].length;
  const start = toCell(enemy);
  const targetKeys = new Set(players.map((player) => `${Math.floor(player.x)},${Math.floor(player.y)}`));
  const queue = [start];
  const visited = new Set([`${start.x},${start.y}`]);
  const parents = new Map();
  const directions = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let foundKey = null;

  while (queue.length) {
    const current = queue.shift();
    const currentKey = `${current.x},${current.y}`;

    if (targetKeys.has(currentKey)) {
      foundKey = currentKey;
      break;
    }

    for (const [dx, dy] of directions) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      const nextKey = `${nx},${ny}`;

      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (map[ny][nx] === 1 || visited.has(nextKey)) continue;

      visited.add(nextKey);
      parents.set(nextKey, currentKey);
      queue.push({ x: nx, y: ny });
    }
  }

  if (!foundKey) {
    return players[0] || null;
  }

  let currentKey = foundKey;
  let previousKey = null;

  while (currentKey !== `${start.x},${start.y}`) {
    previousKey = currentKey;
    currentKey = parents.get(currentKey);
    if (!currentKey) break;
  }

  const nextKey = previousKey || foundKey;
  const [cellX, cellY] = nextKey.split(",").map(Number);
  return {
    x: cellX + 0.5,
    y: cellY + 0.5,
  };
}

function roomSummary(room) {
  return {
    id: room.id,
    name: room.name,
    status: room.status,
    playerCount: room.players.size,
    hostId: room.hostId,
  };
}

function emitRooms(io) {
  io.emit("rooms:list", { rooms: [...rooms.values()].map(roomSummary), maxRooms: MAX_ROOMS });
}

function roomPlayers(room) {
  return [...room.players.values()].map((player) => ({
    id: player.id,
    name: player.name,
    alive: player.alive,
  }));
}

function emitRoom(io, room) {
  io.to(room.id).emit("room:state", {
    room: {
      id: room.id,
      name: room.name,
      hostId: room.hostId,
      status: room.status,
      playerCount: room.players.size,
      players: roomPlayers(room),
    },
  });
  emitRooms(io);
}

function livingPlayers(room) {
  return [...room.players.values()].filter((player) => player.alive);
}

function assignSpectators(room) {
  const living = livingPlayers(room);
  for (const player of room.players.values()) {
    player.spectatingId = player.alive ? player.id : living[0]?.id || null;
  }
}

function gameState(room) {
  assignSpectators(room);
  return {
    roomId: room.id,
    roomName: room.name,
    status: room.status,
    map: room.map,
    players: [...room.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      x: player.x,
      y: player.y,
      angle: player.angle,
      alive: player.alive,
      spectatingId: player.spectatingId,
      animState: player.animState,
    })),
    enemy: {
      x: room.enemy.x,
      y: room.enemy.y,
      targetId: room.enemy.targetId,
      alerted: room.enemy.alerted,
    },
    gameOverAt: room.gameOverAt,
  };
}

function emitGame(io, room) {
  io.to(room.id).emit("game:state", gameState(room));
}

function spawnSlots() {
  return [
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
    { x: 3.5, y: 3.5, angle: 0 },
  ];
}

function resetForMatch(room) {
  const slots = spawnSlots();
  let index = 0;
  for (const player of room.players.values()) {
    const spawn = slots[index % slots.length];
    player.x = spawn.x;
    player.y = spawn.y;
    player.angle = spawn.angle;
    player.input = { forward: 0, strafe: 0, turn: 0 };
    player.alive = true;
    player.animState = "idle";
    player.spectatingId = player.id;
    index += 1;
  }

  room.enemy.x = 24.5;
  room.enemy.y = 24.5;
  room.enemy.targetId = null;
  room.enemy.alerted = false;
  room.status = "playing";
  room.gameOverAt = null;
}

function removeRoom(io, roomId, returnToMenu = false) {
  const room = rooms.get(roomId);
  if (!room) return;

  for (const player of room.players.values()) {
    const socket = io.sockets.sockets.get(player.id);
    if (socket) {
      socket.leave(room.id);
      socket.emit("room:left", { returnToMenu });
    }
    const session = sessions.get(player.id);
    if (session) session.roomId = null;
  }

  rooms.delete(roomId);
  emitRooms(io);
}

function leaveRoom(io, socket, options = {}) {
  const session = sessions.get(socket.id);
  if (!session?.roomId) return;

  const room = rooms.get(session.roomId);
  session.roomId = null;

  if (!room) {
    socket.emit("room:left", { returnToMenu: !!options.returnToMenu });
    emitRooms(io);
    return;
  }

  const departed = room.players.get(socket.id);
  room.players.delete(socket.id);
  socket.leave(room.id);
  socket.emit("room:left", { returnToMenu: !!options.returnToMenu });

  if (!room.players.size) {
    rooms.delete(room.id);
    emitRooms(io);
    return;
  }

  if (room.hostId === socket.id) {
    room.hostId = room.players.keys().next().value;
  }

  if (room.status === "playing" && departed?.alive) {
    assignSpectators(room);
  }

  emitRoom(io, room);
  emitGame(io, room);
}

function createRoom(io, socket, roomName, playerName) {
  if (rooms.size >= MAX_ROOMS) {
    socket.emit("server:error", { message: `Limite de ${MAX_ROOMS} salas atingido.` });
    return;
  }

  leaveRoom(io, socket);

  const room = {
    id: randomRoomId(),
    name: sanitize(roomName, "Sala"),
    hostId: socket.id,
    status: "lobby",
    map: sharedMap,
    players: new Map(),
    enemy: { x: 24.5, y: 3.5, targetId: null, alerted: false },
    gameOverAt: null,
  };

  const player = {
    id: socket.id,
    name: sanitize(playerName, "Jogador"),
    x: 3.5,
    y: 3.5,
    angle: 0,
    alive: true,
    input: { forward: 0, strafe: 0, turn: 0 },
    animState: "idle",
    spectatingId: socket.id,
  };

  room.players.set(socket.id, player);
  rooms.set(room.id, room);

  socket.join(room.id);
  sessions.get(socket.id).roomId = room.id;
  sessions.get(socket.id).playerName = player.name;
  emitRoom(io, room);
}

function joinRoom(io, socket, roomId, playerName) {
  const room = rooms.get(String(roomId || "").trim().toUpperCase());
  if (!room) {
    socket.emit("server:error", { message: "Sala nao encontrada." });
    return;
  }

  leaveRoom(io, socket);

  const slot = spawnSlots()[room.players.size % spawnSlots().length];
  const player = {
    id: socket.id,
    name: sanitize(playerName, "Jogador"),
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    alive: room.status !== "playing",
    input: { forward: 0, strafe: 0, turn: 0 },
    animState: "idle",
    spectatingId: null,
  };

  room.players.set(socket.id, player);
  socket.join(room.id);
  sessions.get(socket.id).roomId = room.id;
  sessions.get(socket.id).playerName = player.name;
  emitRoom(io, room);
  emitGame(io, room);
}

function collideMove(player, map, dx, dy) {
  const nextX = player.x + dx;
  const nextY = player.y + dy;

  if (canOccupy(map, nextX, player.y)) player.x = nextX;
  if (canOccupy(map, player.x, nextY)) player.y = nextY;
}

function endGame(io, room) {
  if (room.status === "gameover") return;

  room.status = "gameover";
  room.gameOverAt = Date.now();
  io.to(room.id).emit("game:over", {
    message: "Todos morreram. Voltando ao menu.",
    endedAt: room.gameOverAt,
  });
  emitRoom(io, room);
  emitGame(io, room);

  setTimeout(() => {
    removeRoom(io, room.id, true);
  }, 3500);
}

function updateRoom(io, room, dt) {
  if (room.status !== "playing") return;

  const alive = livingPlayers(room);
  if (!alive.length) {
    endGame(io, room);
    return;
  }

  for (const player of alive) {
    player.angle += player.input.turn * TURN_SPEED * dt;

    const forwardX = Math.cos(player.angle);
    const forwardY = Math.sin(player.angle);
    const sideX = Math.cos(player.angle + Math.PI / 2);
    const sideY = Math.sin(player.angle + Math.PI / 2);
    const moveX = (forwardX * player.input.forward + sideX * player.input.strafe) * PLAYER_SPEED * dt;
    const moveY = (forwardY * player.input.forward + sideY * player.input.strafe) * PLAYER_SPEED * dt;

    player.animState = Math.abs(player.input.forward) > 0 || Math.abs(player.input.strafe) > 0 ? "walking" : "idle";
    collideMove(player, room.map, moveX, moveY);
  }

  let target = alive[0];
  let bestDistance = Infinity;

  for (const player of alive) {
    const distance = Math.hypot(player.x - room.enemy.x, player.y - room.enemy.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      target = player;
    }
  }

  room.enemy.targetId = target.id;
  room.enemy.alerted = hasLineOfSight(room.map, room.enemy, target);

  const pathTarget = findNextbotPathTarget(room.map, room.enemy, alive);
  const dx = pathTarget.x - room.enemy.x;
  const dy = pathTarget.y - room.enemy.y;
  const distance = Math.hypot(dx, dy) || 1;
  const currentSpeed = room.enemy.alerted ? NEXTBOT_ALERT_SPEED : NEXTBOT_SPEED;
  const stepX = (dx / distance) * currentSpeed * dt;
  const stepY = (dy / distance) * currentSpeed * dt;

  if (canOccupy(room.map, room.enemy.x + stepX, room.enemy.y, 0.28)) room.enemy.x += stepX;
  if (canOccupy(room.map, room.enemy.x, room.enemy.y + stepY, 0.28)) room.enemy.y += stepY;

  for (const player of alive) {
    const hitDistance = Math.hypot(player.x - room.enemy.x, player.y - room.enemy.y);
    if (hitDistance <= NEXTBOT_KILL_DISTANCE) {
      player.alive = false;
      player.input = { forward: 0, strafe: 0, turn: 0 };
      player.animState = "idle";
    }
  }

  if (!livingPlayers(room).length) {
    endGame(io, room);
    return;
  }

  emitGame(io, room);
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/api/rooms") {
    sendJson(res, 200, { rooms: [...rooms.values()].map(roomSummary), maxRooms: MAX_ROOMS });
    return;
  }

  const requested = url.pathname === "/" ? path.join(ROOT, "index.html") : path.join(ROOT, url.pathname);
  const normalized = path.normalize(requested);
  if (!normalized.startsWith(ROOT)) {
    sendJson(res, 403, { error: "Caminho invalido." });
    return;
  }

  await sendFile(res, normalized);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    sendJson(res, 500, { error: "Falha interna.", detail: error.message });
  });
});

const io = new Server(server, { cors: { origin: "*" } });

io.on("connection", (socket) => {
  sessions.set(socket.id, { roomId: null, playerName: `Jogador-${socket.id.slice(0, 4)}` });
  socket.emit("rooms:list", { rooms: [...rooms.values()].map(roomSummary), maxRooms: MAX_ROOMS });

  socket.on("player:setName", ({ playerName }) => {
    const session = sessions.get(socket.id);
    if (!session) return;
    session.playerName = sanitize(playerName, session.playerName);

    if (!session.roomId) return;
    const room = rooms.get(session.roomId);
    const player = room?.players.get(socket.id);
    if (player) {
      player.name = session.playerName;
      emitRoom(io, room);
      emitGame(io, room);
    }
  });

  socket.on("room:create", ({ roomName, playerName }) => createRoom(io, socket, roomName, playerName));
  socket.on("room:join", ({ roomId, playerName }) => joinRoom(io, socket, roomId, playerName));
  socket.on("room:leave", () => leaveRoom(io, socket));

  socket.on("game:start", () => {
    const session = sessions.get(socket.id);
    const room = session?.roomId ? rooms.get(session.roomId) : null;
    if (!room) return;
    if (room.hostId !== socket.id) {
      socket.emit("server:error", { message: "So o host pode iniciar." });
      return;
    }
    if (room.status !== "lobby") return;

    resetForMatch(room);
    emitRoom(io, room);
    emitGame(io, room);
  });

  socket.on("player:input", (input) => {
    const session = sessions.get(socket.id);
    const room = session?.roomId ? rooms.get(session.roomId) : null;
    const player = room?.players.get(socket.id);
    if (!player || !player.alive || room.status !== "playing") return;

    player.input = {
      forward: Math.max(-1, Math.min(1, Number(input?.forward) || 0)),
      strafe: Math.max(-1, Math.min(1, Number(input?.strafe) || 0)),
      turn: Math.max(-1, Math.min(1, Number(input?.turn) || 0)),
    };
  });

  socket.on("player:look", ({ angle }) => {
    const session = sessions.get(socket.id);
    const room = session?.roomId ? rooms.get(session.roomId) : null;
    const player = room?.players.get(socket.id);
    if (!player || !player.alive || room.status !== "playing") return;
    if (Number.isFinite(angle)) {
      player.angle = angle;
    }
  });

  socket.on("disconnect", () => {
    leaveRoom(io, socket);
    sessions.delete(socket.id);
  });
});

setInterval(() => {
  for (const room of rooms.values()) {
    updateRoom(io, room, TICK_MS / 1000);
  }
}, TICK_MS);

server.listen(PORT, () => {
  process.stdout.write(`Servidor do jogo pronto em http://127.0.0.1:${PORT}\n`);
});
