class Game {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');

        this.menuScreen = document.getElementById('menu-screen');
        this.browserScreen = document.getElementById('browser-screen');
        this.lobbyScreen = document.getElementById('lobby-screen');
        this.hud = document.getElementById('hud');
        this.infoPanel = document.getElementById('info-panel');
        this.gameOverlay = document.getElementById('game-overlay');
        this.overlayTitle = document.getElementById('overlay-title');
        this.overlayCopy = document.getElementById('overlay-copy');
        this.jumpscareOverlay = document.getElementById('jumpscare-overlay');
        this.deathOverlay = document.getElementById('death-overlay');
        this.deathCopy = document.getElementById('death-copy');
        this.toast = document.getElementById('toast');

        this.playerNameInput = document.getElementById('player-name-input');
        this.roomNameInput = document.getElementById('room-name-input');
        this.roomList = document.getElementById('room-list');
        this.roomLimitNote = document.getElementById('room-limit-note');
        this.lobbyRoomCode = document.getElementById('lobby-room-code');
        this.lobbyRoomName = document.getElementById('lobby-room-name');
        this.playerList = document.getElementById('player-list');
        this.hostNote = document.getElementById('host-note');
        this.roomNameHud = document.getElementById('room-name');
        this.lifeStatus = document.getElementById('player-life-status');
        this.spectatorStatus = document.getElementById('spectator-status');

        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;

        this.FOV = Math.PI / 3;
        this.maxDistance = 20;
        this.wallHeight = 1;

        this.spriteConfig = {
            cols: 5,
            rows: 9,
            totalFrames: 43,
            animations: {
                idle: { startFrame: 0, endFrame: 0, speedSeconds: 1.0, loop: true },
                walking: { startFrame: 5, endFrame: 20, speedSeconds: 1.13, loop: true }
            }
        };

        this.textures = {};
        this.textureCache = {};
        this.totalTextures = 4;
        this.texturesLoaded = 0;
        this.floorPattern = null;
        this.professorVoice = new Audio('assets/voice.mp3');
        this.professorVoice.loop = true;
        this.professorVoice.preload = 'auto';
        this.professorVoice.volume = 1;
        this.audioContext = null;
        this.voiceSource = null;
        this.voiceGainNode = null;
        this.currentVoiceGain = 0;

        this.state = {
            view: 'menu',
            selfId: null,
            room: null,
            rooms: [],
            maxRooms: 10,
            game: null,
            playerName: localStorage.getItem('cnu-player-name') || 'Jogador',
            returnToMenuOnLeave: false,
            deathSequenceRunning: false,
            previousAlive: true
        };

        this.playerNameInput.value = this.state.playerName;

        this.keys = {};
        this.mouseLocked = false;
        this.lastFrame = 0;
        this.then = Date.now();
        this.fps = 0;
        this.frameCount = 0;
        this.fpsTime = 0;
        this.toastTimer = null;

        this.socket = io();

        this.loadTextures();
        this.setupUi();
        this.setupSocket();
        this.setupEventListeners();
        this.gameLoop();
    }

    loadTextures() {
        const wallImg = new Image();
        wallImg.onload = () => {
            this.textures.wall = wallImg;
            this.texturesLoaded++;
        };
        wallImg.src = 'assets/wall_texture.png';

        const sheetImg = new Image();
        sheetImg.onload = () => {
            this.textures.playerSheet = sheetImg;
            const w = sheetImg.width;
            const h = sheetImg.height;
            const cols = this.spriteConfig.cols;
            const rows = this.spriteConfig.rows;
            const frames = this.spriteConfig.totalFrames;
            const frameW = Math.floor(w / cols);
            const frameH = Math.floor(h / rows);
            this.textures.playerMeta = { frameWidth: frameW, frameHeight: frameH, frames, cols, rows };
            this.texturesLoaded++;
        };
        sheetImg.src = 'assets/player_spritesheet.png';

        const professorImg = new Image();
        professorImg.onload = () => {
            this.textures.professor = professorImg;
            this.texturesLoaded++;
        };
        professorImg.src = 'assets/professor.png';

        this.textures.floor = this.generateFloorTexture();
        this.texturesLoaded++;
    }

    generateFloorTexture() {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = 'rgb(187,186,179)';
        ctx.fillRect(0, 0, size, size);

        for (let i = 0; i < 1800; i++) {
            const dark = Math.floor(Math.random() * 80);
            ctx.fillStyle = `rgba(${dark},${dark},${dark},${0.15 + Math.random() * 0.4})`;
            ctx.beginPath();
            ctx.arc(Math.random() * size, Math.random() * size, 0.2 + Math.random() * 0.8, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.fillStyle = 'rgb(111,110,105)';
        for (let line = 0; line <= size; line += size / 2) {
            ctx.fillRect(line, 0, 2, size);
            ctx.fillRect(0, line, size, 2);
        }

        return canvas;
    }

    setupUi() {
        document.getElementById('start-button').addEventListener('click', () => {
            this.ensureVoicePlayback();
            this.setView('browser');
        });
        document.getElementById('back-to-menu-button').addEventListener('click', () => this.setView('menu'));
        document.getElementById('create-room-button').addEventListener('click', () => this.createRoom());
        document.getElementById('refresh-rooms-button').addEventListener('click', () => this.fetchRooms());
        document.getElementById('launch-game-button').addEventListener('click', () => this.socket.emit('game:start'));
        document.getElementById('leave-room-button').addEventListener('click', () => this.socket.emit('room:leave'));
        this.playerNameInput.addEventListener('change', () => this.savePlayerName());
    }

    setupSocket() {
        this.socket.on('connect', () => {
            this.state.selfId = this.socket.id;
            this.savePlayerName();
            this.fetchRooms();
        });

        this.socket.on('rooms:list', ({ rooms, maxRooms }) => {
            this.state.rooms = rooms || [];
            this.state.maxRooms = maxRooms || 10;
            this.renderRooms();
        });

        this.socket.on('room:state', ({ room }) => {
            this.state.room = room;
            this.renderLobby();
            if (room.status === 'lobby') this.setView('lobby');
        });

        this.socket.on('game:state', (payload) => {
            const previousSelf = this.getSelfPlayer();
            this.state.game = payload;
            const currentSelf = this.getSelfPlayer();
            if (previousSelf?.alive && currentSelf && !currentSelf.alive && !this.state.deathSequenceRunning) {
                this.runDeathSequence();
            }
            this.state.previousAlive = currentSelf?.alive ?? true;
            if (payload.status === 'playing' || payload.status === 'gameover') {
                this.setView('game');
            }
        });

        this.socket.on('game:over', ({ message }) => {
            this.state.returnToMenuOnLeave = true;
            this.overlayTitle.textContent = 'Todos morreram';
            this.overlayCopy.textContent = message;
            this.gameOverlay.classList.remove('hidden');
            this.releasePointerLock();
            this.setVoiceGainImmediate(0);
        });

        this.socket.on('room:left', ({ returnToMenu } = {}) => {
            this.state.room = null;
            this.state.game = null;
            this.gameOverlay.classList.add('hidden');
            this.jumpscareOverlay.classList.add('hidden');
            this.jumpscareOverlay.classList.remove('active');
            this.deathOverlay.classList.add('hidden');
            this.releasePointerLock();
            this.setView(returnToMenu || this.state.returnToMenuOnLeave ? 'menu' : 'browser');
            this.state.returnToMenuOnLeave = false;
            this.state.deathSequenceRunning = false;
            this.setVoiceGainImmediate(0);
        });

        this.socket.on('server:error', ({ message }) => this.showToast(message));
    }

    setupEventListeners() {
        document.addEventListener('keydown', (e) => {
            this.keys[e.key.toLowerCase()] = true;
            this.handleKeyPress(e.key.toLowerCase());
            this.sendInput();
        });

        document.addEventListener('keyup', (e) => {
            this.keys[e.key.toLowerCase()] = false;
            this.sendInput();
        });

        document.addEventListener('mousemove', (e) => {
            if (!this.isActiveLocalPlayer()) return;
            if (document.pointerLockElement === this.canvas) {
                const self = this.getSelfPlayer();
                if (!self) return;
                const nextAngle = self.angle + (e.movementX || 0) * 0.005;
                this.socket.emit('player:look', { angle: nextAngle });
            }
        });

        this.canvas.addEventListener('click', () => {
            this.ensureVoicePlayback();
            if (this.isActiveLocalPlayer()) {
                this.canvas.requestPointerLock();
            }
        });

        document.addEventListener('pointerlockchange', () => {
            this.mouseLocked = document.pointerLockElement === this.canvas;
        });

        window.addEventListener('resize', () => {
            this.canvas.width = window.innerWidth;
            this.canvas.height = window.innerHeight;
        });
    }

    async fetchRooms() {
        try {
            const response = await fetch('/api/rooms', { cache: 'no-store' });
            const payload = await response.json();
            this.state.rooms = payload.rooms || [];
            this.state.maxRooms = payload.maxRooms || 10;
            this.renderRooms();
        } catch {
            this.showToast('Nao foi possivel carregar as salas.');
        }
    }

    savePlayerName() {
        this.state.playerName = this.playerNameInput.value.trim() || 'Jogador';
        localStorage.setItem('cnu-player-name', this.state.playerName);
        this.socket.emit('player:setName', { playerName: this.state.playerName });
    }

    setView(view) {
        this.state.view = view;
        this.menuScreen.classList.toggle('active', view === 'menu');
        this.browserScreen.classList.toggle('active', view === 'browser');
        this.lobbyScreen.classList.toggle('active', view === 'lobby');
        this.hud.classList.toggle('hidden', view !== 'game');
        this.infoPanel.classList.toggle('hidden', view !== 'game');
        if (view !== 'game') {
            this.releasePointerLock();
        }
    }

    releasePointerLock() {
        if (document.pointerLockElement === this.canvas) {
            document.exitPointerLock();
        }
    }

    ensureVoicePlayback() {
        if (!this.audioContext) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) {
                this.audioContext = new AudioContextClass();
                this.voiceSource = this.audioContext.createMediaElementSource(this.professorVoice);
                this.voiceGainNode = this.audioContext.createGain();
                this.voiceGainNode.gain.value = 0;
                this.voiceSource.connect(this.voiceGainNode);
                this.voiceGainNode.connect(this.audioContext.destination);
            }
        }

        if (this.audioContext?.state === 'suspended') {
            this.audioContext.resume().catch(() => {});
        }

        if (this.professorVoice.paused) {
            this.professorVoice.play().catch(() => {});
        }
    }

    setVoiceGainSmooth(value, timeSeconds = 0.18) {
        if (!this.voiceGainNode || !this.audioContext) return;
        const now = this.audioContext.currentTime;
        this.voiceGainNode.gain.cancelScheduledValues(now);
        this.voiceGainNode.gain.setTargetAtTime(value, now, Math.max(0.01, timeSeconds));
        this.currentVoiceGain = value;
    }

    setVoiceGainImmediate(value) {
        if (!this.voiceGainNode || !this.audioContext) return;
        const now = this.audioContext.currentTime;
        this.voiceGainNode.gain.cancelScheduledValues(now);
        this.voiceGainNode.gain.setValueAtTime(value, now);
        this.currentVoiceGain = value;
    }

    createRoom() {
        this.savePlayerName();
        const roomName = this.roomNameInput.value.trim() || `Sala ${Math.floor(Math.random() * 99) + 1}`;
        this.socket.emit('room:create', {
            roomName,
            playerName: this.state.playerName
        });
    }

    renderRooms() {
        this.roomList.innerHTML = '';
        this.roomLimitNote.textContent = `${this.state.rooms.length}/${this.state.maxRooms} salas criadas.`;

        if (!this.state.rooms.length) {
            const empty = document.createElement('div');
            empty.className = 'room-card';
            empty.innerHTML = '<div><strong>Nenhuma sala</strong><p>Crie a primeira partida.</p></div>';
            this.roomList.append(empty);
            return;
        }

        this.state.rooms.forEach((room) => {
            const card = document.createElement('div');
            card.className = 'room-card';
            card.innerHTML = `
                <div>
                    <strong>${room.name}</strong>
                    <p>Codigo ${room.id} • ${room.playerCount} jogador(es)</p>
                </div>
            `;

            const side = document.createElement('div');
            const badge = document.createElement('span');
            badge.className = 'status-pill';
            badge.textContent = room.status === 'playing' ? 'Em jogo' : room.status === 'gameover' ? 'Encerrando' : 'Lobby';

            const join = document.createElement('button');
            join.className = 'ghost-button';
            join.textContent = 'Entrar';
            join.addEventListener('click', () => {
                this.savePlayerName();
                this.socket.emit('room:join', {
                    roomId: room.id,
                    playerName: this.state.playerName
                });
            });

            side.append(badge, join);
            card.append(side);
            this.roomList.append(card);
        });
    }

    renderLobby() {
        if (!this.state.room) return;

        this.lobbyRoomCode.textContent = `Sala ${this.state.room.id}`;
        this.lobbyRoomName.textContent = this.state.room.name;
        this.playerList.innerHTML = '';

        this.state.room.players.forEach((player) => {
            const card = document.createElement('div');
            card.className = 'player-card';
            card.innerHTML = `
                <div>
                    <strong>${player.name}${player.id === this.state.room.hostId ? ' • Host' : ''}</strong>
                    <p>${player.alive ? 'Pronto para correr' : 'Vai assistir a rodada'}</p>
                </div>
                <span class="status-pill">${player.id === this.state.selfId ? 'Voce' : 'Convidado'}</span>
            `;
            this.playerList.append(card);
        });

        const isHost = this.state.room.hostId === this.state.selfId;
        document.getElementById('launch-game-button').classList.toggle('hidden', !isHost);
        this.hostNote.textContent = isHost ? 'Voce pode iniciar a partida.' : 'Apenas o host pode iniciar.';
    }

    showToast(message) {
        this.toast.textContent = message;
        this.toast.classList.remove('hidden');
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => this.toast.classList.add('hidden'), 3000);
    }

    handleKeyPress(key) {
        void key;
    }

    isActiveLocalPlayer() {
        const self = this.getSelfPlayer();
        return this.state.view === 'game' && !!self?.alive && this.state.game?.status === 'playing';
    }

    getSelfPlayer() {
        return this.state.game?.players?.find((player) => player.id === this.state.selfId) || null;
    }

    getObservedPlayer() {
        const players = this.state.game?.players || [];
        const self = this.getSelfPlayer();
        if (!self) return players[0] || null;
        if (self.alive) return self;
        return players.find((player) => player.id === self.spectatingId) || players.find((player) => player.alive) || self;
    }

    sendInput() {
        if (this.state.view !== 'game') return;
        const forward = (this.keys['w'] ? 1 : 0) - (this.keys['s'] ? 1 : 0);
        const strafe = (this.keys['d'] ? 1 : 0) - (this.keys['a'] ? 1 : 0);
        const turn = (this.keys['arrowright'] ? 1 : 0) - (this.keys['arrowleft'] ? 1 : 0);
        this.socket.emit('player:input', { forward, strafe, turn });
    }

    currentMap() {
        return this.state.game?.map || [[1, 1], [1, 1]];
    }

    castRay(player, angle) {
        const map = this.currentMap();
        const mapWidth = map[0].length;
        const mapHeight = map.length;
        let rayDirX = Math.cos(angle);
        let rayDirY = Math.sin(angle);
        let mapX = Math.floor(player.x);
        let mapY = Math.floor(player.y);
        let sideDistX;
        let sideDistY;
        let deltaDistX = Math.abs(1 / rayDirX);
        let deltaDistY = Math.abs(1 / rayDirY);
        let stepX;
        let stepY;
        let hit = 0;
        let side = 0;

        if (rayDirX < 0) {
            stepX = -1;
            sideDistX = (player.x - mapX) * deltaDistX;
        } else {
            stepX = 1;
            sideDistX = (mapX + 1.0 - player.x) * deltaDistX;
        }

        if (rayDirY < 0) {
            stepY = -1;
            sideDistY = (player.y - mapY) * deltaDistY;
        } else {
            stepY = 1;
            sideDistY = (mapY + 1.0 - player.y) * deltaDistY;
        }

        while (hit === 0) {
            if (sideDistX < sideDistY) {
                sideDistX += deltaDistX;
                mapX += stepX;
                side = 0;
            } else {
                sideDistY += deltaDistY;
                mapY += stepY;
                side = 1;
            }

            if (mapX < 0 || mapX >= mapWidth || mapY < 0 || mapY >= mapHeight) {
                hit = 1;
                break;
            }

            if (map[mapY][mapX] === 1) {
                hit = 1;
            }
        }

        let distance;
        if (side === 0) {
            distance = (mapX - player.x + (1 - stepX) / 2) / rayDirX;
        } else {
            distance = (mapY - player.y + (1 - stepY) / 2) / rayDirY;
        }

        const hitX = player.x + rayDirX * distance;
        const hitY = player.y + rayDirY * distance;
        let texCoord;

        if (side === 0) {
            texCoord = hitY - Math.floor(hitY);
            if (rayDirX > 0) texCoord = 1 - texCoord;
        } else {
            texCoord = hitX - Math.floor(hitX);
            if (rayDirY < 0) texCoord = 1 - texCoord;
        }

        if (distance < 0.0001) distance = 0.0001;
        return { distance, texCoord, hitVertical: side === 0 };
    }

    render() {
        this.ctx.fillStyle = '#000';
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        if (this.state.view !== 'game' || !this.state.game) {
            this.setVoiceGainImmediate(0);
            return;
        }

        const cameraPlayer = this.getObservedPlayer();
        if (!cameraPlayer) return;

        const screenWidth = this.canvas.width;
        const screenHeight = this.canvas.height;

        this.ctx.fillStyle = '#000';
        this.ctx.fillRect(0, 0, screenWidth, screenHeight / 2);
        this.renderFloor(screenWidth, screenHeight, cameraPlayer);

        if (!this.zBuffer || this.zBuffer.length !== screenWidth) {
            this.zBuffer = new Float32Array(screenWidth);
        }

        for (let x = 0; x < screenWidth; x++) {
            const rayRatio = (x / screenWidth) - 0.5;
            const rayAngle = cameraPlayer.angle + rayRatio * this.FOV;
            const ray = this.castRay(cameraPlayer, rayAngle);
            let distance = ray.distance * Math.cos(rayAngle - cameraPlayer.angle);
            distance = Math.max(distance, 0.0001);
            this.zBuffer[x] = distance;

            const wallHeight = (screenHeight / distance) * 0.5;
            const wallTop = (screenHeight - wallHeight) / 2;

            if (this.textures.wall && this.textures.wall.complete) {
                const textureWidth = this.textures.wall.width;
                const textureHeight = this.textures.wall.height;
                const textureX = Math.floor(ray.texCoord * textureWidth);
                this.ctx.drawImage(this.textures.wall, textureX, 0, 1, textureHeight, x, wallTop, 1, wallHeight);
            } else {
                this.ctx.fillStyle = '#777';
                this.ctx.fillRect(x, wallTop, 1, wallHeight);
            }

            const darkness = Math.min(1, 0.4 + 0.5 * (distance / 2.7));
            this.ctx.fillStyle = `rgba(0,0,0,${darkness})`;
            this.ctx.fillRect(x, wallTop, 1, wallHeight);
        }

        this.renderPlayers(screenWidth, screenHeight, cameraPlayer);
        this.renderNextbot(screenWidth, screenHeight, cameraPlayer);

        this.updateHud(cameraPlayer);
        this.updateProfessorAudio(cameraPlayer);
    }

    renderFloor(screenWidth, screenHeight, cameraPlayer) {
        const horizonY = screenHeight / 2;

        if (!this.floorPattern) {
            this.floorPattern = this.ctx.createPattern(this.textures.floor, 'repeat');
        }

        const texW = this.textures.floor.width;
        const texH = this.textures.floor.height;
        const leftAngle = cameraPlayer.angle - this.FOV / 2;
        const rightAngle = cameraPlayer.angle + this.FOV / 2;
        const cosLeft = Math.cos(leftAngle);
        const sinLeft = Math.sin(leftAngle);
        const cosRight = Math.cos(rightAngle);
        const sinRight = Math.sin(rightAngle);
        const px = cameraPlayer.x;
        const py = cameraPlayer.y;
        const xform = { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 };

        this.ctx.fillStyle = '#0f0f0f';
        this.ctx.fillRect(0, horizonY, screenWidth, screenHeight / 2);

        let screenY = Math.ceil(horizonY + horizonY * 0.5 / this.maxDistance);
        while (screenY < screenHeight) {
            const pixelsFromHorizon = screenY - horizonY + 1;
            const rowDistance = (horizonY / pixelsFromHorizon) * 0.5;
            const leftX = px + cosLeft * rowDistance;
            const leftY = py + sinLeft * rowDistance;
            const rightX = px + cosRight * rowDistance;
            const rightY = py + sinRight * rowDistance;
            const du = (rightX - leftX) * 2 * texW / screenWidth;
            const dv = (rightY - leftY) * 2 * texH / screenWidth;
            const u0 = leftX * 2 * texW;
            const v0 = leftY * 2 * texH;
            const len2 = du * du + dv * dv;
            if (len2 < 1e-10) {
                screenY++;
                continue;
            }
            const len = Math.sqrt(len2);
            xform.a = du / len2;
            xform.b = -dv / len;
            xform.c = dv / len2;
            xform.d = du / len;
            xform.e = -(du * u0 + dv * v0) / len2;
            xform.f = screenY + (dv * u0 - du * v0) / len;

            this.floorPattern.setTransform(xform);
            this.ctx.fillStyle = this.floorPattern;
            this.ctx.fillRect(0, screenY, screenWidth, 1);

            const darkness = Math.min(1, 0.42 + 0.44 * (rowDistance / 2.7));
            this.ctx.fillStyle = `rgba(0,0,0,${darkness})`;
            this.ctx.fillRect(0, screenY, screenWidth, 1);
            screenY++;
        }
    }

    renderPlayers(screenWidth, screenHeight, cameraPlayer) {
        if (!this.state.game?.players?.length || !this.textures.playerSheet) return;

        for (const player of this.state.game.players) {
            if (player.id === cameraPlayer.id) continue;
            this.renderSprite({
                x: player.x,
                y: player.y,
                angle: player.angle,
                screenWidth,
                screenHeight,
                cameraPlayer,
                distScale: 0.5,
                source: this.textures.playerSheet,
                frame: this.getPlayerFrame(player),
                label: player.name,
                zClip: true
            });
        }
    }

    renderNextbot(screenWidth, screenHeight, cameraPlayer) {
        if (!this.state.game?.enemy || !this.textures.professor) return;

        this.renderSprite({
            x: this.state.game.enemy.x,
            y: this.state.game.enemy.y,
            angle: 0,
            screenWidth,
            screenHeight,
            cameraPlayer,
            distScale: 0.68,
            source: this.textures.professor,
            frame: { sx: 0, sy: 0, sw: this.textures.professor.width, sh: this.textures.professor.height },
            zClip: true
        });
    }

    getPlayerFrame(player) {
        const meta = this.textures.playerMeta;
        const animState = player.animState === 'walking' ? 'walking' : 'idle';
        const anim = this.spriteConfig.animations[animState];
        const frameCount = anim.endFrame - anim.startFrame + 1;
        let frameIndex = anim.startFrame;

        if (frameCount > 1) {
            const time = performance.now() / 1000;
            const progress = (time % anim.speedSeconds) / anim.speedSeconds;
            frameIndex = anim.startFrame + Math.floor(progress * frameCount);
        }

        const col = frameIndex % meta.cols;
        const row = Math.floor(frameIndex / meta.cols);
        return {
            sx: col * meta.frameWidth,
            sy: row * meta.frameHeight,
            sw: meta.frameWidth,
            sh: meta.frameHeight
        };
    }

    renderSprite({ x, y, screenWidth, screenHeight, cameraPlayer, distScale, source, frame, label, zClip }) {
        const dx = x - cameraPlayer.x;
        const dy = y - cameraPlayer.y;
        const dist = Math.hypot(dx, dy);
        const angleTo = Math.atan2(dy, dx);
        let relativeAngle = angleTo - cameraPlayer.angle;
        while (relativeAngle <= -Math.PI) relativeAngle += Math.PI * 2;
        while (relativeAngle > Math.PI) relativeAngle -= Math.PI * 2;

        if (Math.abs(relativeAngle) > this.FOV / 2 + 0.25 || dist > this.maxDistance) return;

        const screenX = screenWidth / 2 + (relativeAngle / this.FOV) * screenWidth;
        let spriteHeight = (screenHeight / dist) * distScale;
        spriteHeight = Math.min(spriteHeight, screenHeight * 1.2);
        const spriteWidth = spriteHeight * (frame.sw / frame.sh);
        const spriteTop = (screenHeight - spriteHeight) / 2;

        const darkness = Math.min(1, 0.42 + 0.38 * (dist / 2.7));
        const brightness = Math.max(0, 100 - darkness * 100);
        this.ctx.filter = `brightness(${brightness}%)`;

        const startX = Math.floor(screenX - spriteWidth / 2);
        const endX = Math.floor(screenX + spriteWidth / 2);

        for (let stripeX = startX; stripeX < endX; stripeX++) {
            if (stripeX < 0 || stripeX >= screenWidth) continue;
            if (zClip && dist >= (this.zBuffer[stripeX] || Infinity)) continue;
            const ratio = (stripeX - startX) / spriteWidth;
            const texX = frame.sx + ratio * frame.sw;
            const texW = frame.sw / spriteWidth;
            this.ctx.drawImage(source, texX, frame.sy, texW, frame.sh, stripeX, spriteTop, 1, spriteHeight);
        }

        this.ctx.filter = 'none';
        if (label) {
            this.ctx.fillStyle = '#fff';
            this.ctx.font = '16px Trebuchet MS';
            this.ctx.textAlign = 'center';
            this.ctx.fillText(label, screenX, spriteTop - 12);
        }
    }

    updateHud(cameraPlayer) {
        const self = this.getSelfPlayer();
        document.getElementById('pos-x').textContent = cameraPlayer.x.toFixed(1);
        document.getElementById('pos-y').textContent = cameraPlayer.y.toFixed(1);
        document.getElementById('angle').textContent = (cameraPlayer.angle * 180 / Math.PI).toFixed(0);
        document.getElementById('fps').textContent = this.fps;
        document.getElementById('multiplayer-status').textContent = `Players: ${this.state.game.players.length}`;
        this.roomNameHud.textContent = this.state.game.roomName;
        this.lifeStatus.textContent = self?.alive ? 'Estado: vivo' : 'Estado: morto';
        this.lifeStatus.style.color = self?.alive ? 'var(--good)' : 'var(--danger)';
        this.spectatorStatus.textContent = self?.alive ? 'Visao: propria' : `Visao: ${cameraPlayer.name}`;
    }

    updateProfessorAudio(cameraPlayer) {
        if (!this.state.game?.enemy) {
            this.setVoiceGainImmediate(0);
            return;
        }

        this.ensureVoicePlayback();
        if (this.state.deathSequenceRunning) return;

        const dx = this.state.game.enemy.x - cameraPlayer.x;
        const dy = this.state.game.enemy.y - cameraPlayer.y;
        const distance = Math.hypot(dx, dy);
        const veryNearDistance = 1.35;
        const nearDistance = 3.2;
        const farDistance = 9.4;

        let nextGain = 0;
        if (distance <= farDistance) {
            if (distance <= veryNearDistance) {
                nextGain = 1.35;
            } else if (distance <= nearDistance) {
                const nearT = 1 - ((distance - veryNearDistance) / (nearDistance - veryNearDistance));
                nextGain = 0.12 + nearT * 0.94;
            } else {
                const farT = 1 - ((distance - nearDistance) / (farDistance - nearDistance));
                nextGain = 0.008 + farT * 0.11;
            }
        }

        if (!this.state.game.enemy.alerted) {
            nextGain *= 0.45;
        }

        this.setVoiceGainSmooth(nextGain, 0.38);
    }

    async runDeathSequence() {
        const self = this.getSelfPlayer();
        if (!self || this.state.deathSequenceRunning) return;

        this.state.deathSequenceRunning = true;
        this.ensureVoicePlayback();
        this.releasePointerLock();

        this.jumpscareOverlay.classList.remove('hidden');
        this.jumpscareOverlay.classList.add('active');
        this.deathOverlay.classList.add('hidden');
        this.setVoiceGainImmediate(3);

        await new Promise((resolve) => setTimeout(resolve, 900));

        this.jumpscareOverlay.classList.add('hidden');
        this.jumpscareOverlay.classList.remove('active');
        this.deathOverlay.classList.remove('hidden');

        const observed = this.getObservedPlayer();
        this.deathCopy.textContent = observed && observed.id !== self.id
            ? `Espectando ${observed.name}...`
            : 'Voltando ao menu...';

        this.setVoiceGainSmooth(observed && observed.id !== self.id ? 0.03 : 0, 0.35);

        await new Promise((resolve) => setTimeout(resolve, 1400));

        this.deathOverlay.classList.add('hidden');
        this.state.deathSequenceRunning = false;
    }

    gameLoop(timestamp) {
        const FRAME_MS = 1000 / 60;
        if (!this.lastFrame) this.lastFrame = timestamp;
        const elapsed = timestamp - this.lastFrame;
        if (elapsed < FRAME_MS - 0.5) {
            requestAnimationFrame((ts) => this.gameLoop(ts));
            return;
        }
        this.lastFrame = timestamp - (elapsed % FRAME_MS);

        const now = Date.now();
        const dt = now - this.then;
        this.then = now;
        this.frameCount++;
        this.fpsTime += dt;
        if (this.fpsTime >= 1000) {
            this.fps = this.frameCount;
            this.frameCount = 0;
            this.fpsTime = 0;
        }

        this.render();
        requestAnimationFrame((ts) => this.gameLoop(ts));
    }
}

window.addEventListener('load', () => {
    new Game();
});
