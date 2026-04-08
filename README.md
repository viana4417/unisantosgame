# Ray Casting Web Game

A classic Wolfenstein-style ray casting engine built with vanilla HTML, CSS, and JavaScript. Designed with multiplayer architecture ready for server integration.

## Features

✅ **Complete Ray Casting Engine**
- Real-time ray casting rendering
- Texture mapping on walls
- Distance-based fog effects
- Full 3D perspective view

✅ **Player Controls**
- WASD movement (forward/backward/strafe)
- Arrow keys or mouse for looking around
- Click to lock mouse cursor
- Smooth collision detection

✅ **Visual Interface**
- Real-time minimap with player direction/position
- HUD showing position, angle, and FPS
- Retro CRT scan-line effect
- Multiple players visible on minimap

✅ **Multiplayer Ready**
- Player object structure designed for multiplayer
- Test mode (press T) to add dummy players
- Architecture prepared for WebSocket server integration
- Player list tracking and rendering

## How to Play

1. Open `index.html` in a web browser
2. Click on the game canvas to lock mouse pointer
3. Use **WASD** to move, **Arrow Keys** to rotate
4. Press **M** to toggle minimap
5. Press **T** to test adding dummy players (for multiplayer testing)

## Game Controls

| Key | Action |
|-----|--------|
| W | Move forward |
| A | Strafe left |
| S | Move backward |
| D | Strafe right |
| Arrow Keys | Rotate view |
| Mouse | Look around (when pointer locked) |
| M | Toggle minimap |
| T | Add test player |
| Click | Lock/unlock cursor |

## Project Structure

```
unisantosgame/
├── index.html          # Main HTML file
├── styles.css          # Game styling (retro theme)
├── game.js             # Game engine (ray casting, rendering)
├── server.js           # Multiplayer server (not implemented)
├── assets/
│   ├── wall_texture.png    # Wall texture
│   └── floor.png           # Floor texture
└── README.md           # This file
```

## Technical Details

### Ray Casting Algorithm
The engine uses a classic ray casting approach:
1. For each vertical line on screen, cast a ray from player position
2. Find intersection with walls in the 2D map
3. Calculate distance to wall
4. Draw vertical slice with height = SCREENHEIGHT / distance
5. Map textures based on hit coordinates

### Map Format
Maps are 2D arrays where:
- `1` = wall
- `0` = empty space

### Rendering Pipeline
1. Draw ceiling (flat color)
2. Draw floor (flat color)
3. Cast rays and draw textured wall columns
4. Draw HUD elements (minimap, stats)

## Multiplayer Architecture (Future)

The game is structured to support multiplayer:
- `player` object: Local player (you)
- `otherPlayers` array: Remote players from server
- Each player has: x, y, angle, color
- Ready to connect to WebSocket server for real-time updates

### Next Steps for Multiplayer

Create a Node.js/WebSocket server that:
1. Manages player connections
2. Broadcasts player positions
3. Handles movement synchronization
4. Manages collision and game state

## Browser Support

Works on modern browsers with:
- Canvas 2D context
- Pointer Lock API
- RequestAnimationFrame
- ES6 JavaScript

## Performance

- Real-time 60 FPS rendering
- Optimized ray casting step size
- Distance-based rendering limits
- Efficient texture mapping

## Future Enhancements

- [ ] Multiplayer server integration (WebSocket)
- [ ] Sprite rendering (enemies, items)
- [ ] Weapon system
- [ ] Level editor
- [ ] Sound effects
- [ ] Lighting system
- [ ] Different wall types
- [ ] Interactive objects
