document.addEventListener('DOMContentLoaded', () => {
    // Get DOM elements
    const canvas = document.getElementById('game-canvas');
    const ctx = canvas.getContext('2d');
    const speedElement = document.getElementById('speed');
    const timeElement = document.getElementById('time');
    const lapElement = document.getElementById('lap');

    /**
     * Manages all audio for the game.
     * Uses the Web Audio API to generate sounds programmatically.
     */
    class SoundManager {
        constructor() {
            this.audioCtx = null;
            this.engineSound = null;
            this.engineGain = null;
        }

        /**
         * Initializes the AudioContext and sets up the engine sound oscillator.
         * This must be called after a user interaction (e.g., key press).
         */
        init() {
            try {
                this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
                this.engineSound = this.audioCtx.createOscillator();
                this.engineGain = this.audioCtx.createGain();
                this.engineSound.type = 'sawtooth'; // A harsh, engine-like sound
                this.engineSound.frequency.setValueAtTime(50, this.audioCtx.currentTime); // Low idle frequency
                this.engineSound.connect(this.engineGain);
                this.engineGain.connect(this.audioCtx.destination);
                this.engineGain.gain.setValueAtTime(0, this.audioCtx.currentTime); // Start muted
                this.engineSound.start();
            } catch (e) {
                console.error("Web Audio API is not supported in this browser");
            }
        }

        /**
         * Updates the engine sound's frequency and volume based on the car's speed.
         * @param {number} speed - The current speed of the car.
         * @param {number} maxSpeed - The maximum possible speed of the car.
         */
        updateEngineSound(speed, maxSpeed) {
            if (!this.audioCtx) return;

            const baseFreq = 50;
            const maxFreq = 250;
            const freq = baseFreq + (Math.abs(speed) / maxSpeed) * (maxFreq - baseFreq);
            this.engineSound.frequency.linearRampToValueAtTime(freq, this.audioCtx.currentTime + 0.1);

            const minVol = 0.05;
            const maxVol = 0.2;
            const volume = minVol + (Math.abs(speed) / maxSpeed) * (maxVol - minVol);
            this.engineGain.gain.linearRampToValueAtTime(speed !== 0 ? volume : 0, this.audioCtx.currentTime + 0.1);
        }
    }

    /**
     * Defines the race track, including its path and checkpoints.
     */
    class Track {
        constructor(width, height) {
            this.roadWidth = 100;
            this.roadColor = "#444";
            this.roadColorRGB = [68, 68, 68]; // For pixel-based collision detection

            // Calculate track dimensions based on canvas size
            const x = width / 2, y = height / 2, trackHeight = height - 200, trackWidth = width - 200, radius = 50;

            // Create the track path using Path2D for performance
            this.path = new Path2D();
            const p1 = { x: x - trackWidth / 2, y: y - trackHeight / 2 }, p2 = { x: x + trackWidth / 2, y: y - trackHeight / 2 }, p3 = { x: x + trackWidth / 2, y: y + trackHeight / 2 }, p4 = { x: x - trackWidth / 2, y: y + trackHeight / 2 };
            this.path.moveTo(p1.x + radius, p1.y);
            this.path.lineTo(p2.x - radius, p2.y);
            this.path.arcTo(p2.x, p2.y, p2.x, p2.y + radius, radius);
            this.path.lineTo(p3.x, p3.y - radius);
            this.path.arcTo(p3.x, p3.y, p3.x - radius, p3.y, radius);
            this.path.lineTo(p4.x + radius, p4.y);
            this.path.arcTo(p4.x, p4.y, p4.x, p4.y - radius, radius);
            this.path.lineTo(p1.x, p1.y + radius);
            this.path.arcTo(p1.x, p1.y, p1.x + radius, p1.y, radius);
            this.path.closePath();

            // Define checkpoint areas
            this.finishLine = { x: x - 50, y: y + trackHeight / 2 - 5, width: 100, height: 10 };
            this.halfwayPoint = { x: x - 50, y: y - trackHeight / 2 - 5, width: 100, height: 10 };
        }

        /**
         * Draws the track and checkpoints on the canvas.
         * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
         */
        draw(ctx) {
            ctx.strokeStyle = this.roadColor;
            ctx.lineWidth = this.roadWidth;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.stroke(this.path);

            // Draw finish line
            ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
            ctx.fillRect(this.finishLine.x, this.finishLine.y, this.finishLine.width, this.finishLine.height);
            ctx.strokeStyle = "white";
            ctx.strokeRect(this.finishLine.x, this.finishLine.y, this.finishLine.width, this.finishLine.height);

            // Draw halfway checkpoint
            ctx.fillStyle = "rgba(255, 255, 0, 0.3)";
            ctx.fillRect(this.halfwayPoint.x, this.halfwayPoint.y, this.halfwayPoint.width, this.halfwayPoint.height);
        }
    }

    /**
     * Represents the player's car, handling its physics, controls, and rendering.
     */
    class Car {
        constructor(x, y, width, height) {
            // Positional and physical properties
            this.x = x; this.y = y; this.width = width; this.height = height;
            this.speed = 0; this.acceleration = 200; this.maxSpeed = 300; this.friction = 100;
            this.angle = 0; this.turnSpeed = 3;
            // Store previous position for collision response
            this.prevX = x; this.prevY = y;
            // Input controls state
            this.controls = { forward: false, backward: false, left: false, right: false };
            this.#addKeyboardListeners();
        }

        /**
         * Sets up keyboard event listeners for car controls (WASD and Arrow keys).
         */
        #addKeyboardListeners() {
            document.onkeydown = (e) => {
                switch (e.key) {
                    case "ArrowLeft": case "a": this.controls.left = true; break;
                    case "ArrowRight": case "d": this.controls.right = true; break;
                    case "ArrowUp": case "w": this.controls.forward = true; break;
                    case "ArrowDown": case "s": this.controls.backward = true; break;
                }
            };
            document.onkeyup = (e) => {
                switch (e.key) {
                    case "ArrowLeft": case "a": this.controls.left = false; break;
                    case "ArrowRight": case "d": this.controls.right = false; break;
                    case "ArrowUp": case "w": this.controls.forward = false; break;
                    case "ArrowDown": case "s": this.controls.backward = false; break;
                }
            };
        }

        /**
         * Updates the car's state based on controls and physics.
         * @param {number} deltaTime - The time elapsed since the last frame.
         */
        update(deltaTime) {
            this.prevX = this.x; this.prevY = this.y;

            // Apply acceleration and braking
            if (this.controls.forward) this.speed += this.acceleration * deltaTime;
            if (this.controls.backward) this.speed -= this.acceleration * deltaTime;

            // Cap speed
            if (this.speed > this.maxSpeed) this.speed = this.maxSpeed;
            if (this.speed < -this.maxSpeed / 2) this.speed = -this.maxSpeed / 2;

            // Apply friction
            if (this.speed > 0) this.speed -= this.friction * deltaTime;
            if (this.speed < 0) this.speed += this.friction * deltaTime;
            if (Math.abs(this.speed) < this.friction * deltaTime) this.speed = 0;

            // Apply turning
            if (this.speed !== 0) {
                const flip = this.speed > 0 ? 1 : -1;
                if (this.controls.left) this.angle -= this.turnSpeed * deltaTime * flip;
                if (this.controls.right) this.angle += this.turnSpeed * deltaTime * flip;
            }

            // Update position
            this.x -= Math.sin(this.angle) * this.speed * deltaTime;
            this.y -= Math.cos(this.angle) * this.speed * deltaTime;
        }

        /**
         * Calculates the world coordinates of the car's four corners.
         * @returns {Array<Object>} An array of {x, y} points.
         */
        getCornerPoints() {
            const points = [], w = this.width / 2, h = this.height / 2;
            const corners = [{ x: -w, y: -h }, { x: w, y: -h }, { x: w, y: h }, { x: -w, y: h }];
            for (const c of corners) {
                // Apply clockwise rotation
                const rX = c.x * Math.cos(this.angle) + c.y * Math.sin(this.angle);
                const rY = -c.x * Math.sin(this.angle) + c.y * Math.cos(this.angle);
                points.push({ x: this.x + rX, y: this.y + rY });
            }
            return points;
        }

        /**
         * Checks for collision with the track boundaries using pixel detection.
         * If a corner is off the road, the car's position is reset.
         * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
         * @param {Track} track - The track object.
         */
        handleCollision(ctx, track) {
            for (const p of this.getCornerPoints()) {
                if (p.x < 0 || p.x >= ctx.canvas.width || p.y < 0 || p.y >= ctx.canvas.height) {
                    this.x = this.prevX; this.y = this.prevY; this.speed = 0; return;
                }
                const pData = ctx.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data;
                if (pData[0] !== track.roadColorRGB[0] || pData[1] !== track.roadColorRGB[1] || pData[2] !== track.roadColorRGB[2]) {
                    this.x = this.prevX; this.y = this.prevY; this.speed = 0; return;
                }
            }
        }

        /**
         * Checks for AABB intersection with a given rectangle.
         * @param {Object} rect - A rectangle object {x, y, width, height}.
         * @returns {boolean} True if intersecting.
         */
        intersects(rect) {
            const carL = this.x - this.width / 2, carR = this.x + this.width / 2;
            const carT = this.y - this.height / 2, carB = this.y + this.height / 2;
            return carL < rect.x + rect.width && carR > rect.x && carT < rect.y + rect.height && carB > rect.y;
        }

        /**
         * Draws the car on the canvas.
         * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
         */
        draw(ctx) {
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(this.angle);
            ctx.fillStyle = "red";
            ctx.fillRect(-this.width / 2, -this.height / 2, this.width, this.height);
            ctx.restore();
        }
    }

    // --- Game Initialization ---
    const soundManager = new SoundManager();
    const track = new Track(canvas.width, canvas.height);
    // Start car just behind the finish line
    const car = new Car(canvas.width / 2, canvas.height / 2 + (canvas.height - 200) / 2 + 20, 30, 50);
    let lastTime = 0;

    // Central object to hold the game's state
    const gameState = {
        laps: 0,
        totalLaps: 3,
        passedHalfway: true, // True at start to allow first finish line crossing
        totalTime: 0,
        lapTimes: [],
        gameStarted: false,
        gameOver: false
    };

    /**
     * Updates game logic related to laps, time, and game state.
     * @param {number} deltaTime - The time elapsed since the last frame.
     */
    function updateGameMechanics(deltaTime) {
        // Start game and audio on first player input
        if (!gameState.gameStarted && (car.controls.forward || car.controls.backward)) {
            gameState.gameStarted = true;
            soundManager.init();
        }
        if (!gameState.gameStarted || gameState.gameOver) return;

        gameState.totalTime += deltaTime;

        // Check for passing the halfway point to ensure forward progress
        if (car.intersects(track.halfwayPoint)) {
            gameState.passedHalfway = true;
        }

        // Check for crossing the finish line to complete a lap
        if (car.intersects(track.finishLine) && gameState.passedHalfway) {
            if (gameState.laps > 0 || gameState.lapTimes.length > 0) {
                gameState.laps++;
                const totalLapTimes = gameState.lapTimes.reduce((a, b) => a + b, 0);
                const currentLapTime = gameState.totalTime - totalLapTimes;
                gameState.lapTimes.push(currentLapTime);
            } else { // First crossing just starts the timer
                gameState.lapTimes.push(gameState.totalTime);
            }
            gameState.passedHalfway = false; // Must pass halfway again for next lap
            if (gameState.laps >= gameState.totalLaps) {
                gameState.gameOver = true;
            }
        }
    }

    /**
     * Updates all the UI elements on the screen.
     */
    function updateUI() {
        speedElement.textContent = Math.round(Math.abs(car.speed) / 10);
        timeElement.textContent = gameState.totalTime.toFixed(2);
        lapElement.textContent = `${Math.min(gameState.laps, gameState.totalLaps)} / ${gameState.totalLaps}`;

        // Display game over message
        if (gameState.gameOver) {
            ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
            ctx.fillRect(0, canvas.height / 2 - 50, canvas.width, 100);
            ctx.fillStyle = "white";
            ctx.font = "40px Arial";
            ctx.textAlign = "center";
            ctx.fillText("Race Finished!", canvas.width / 2, canvas.height / 2);
            // Don't count the first "lap" (start to finish line) in best lap calculation
            const bestLap = gameState.lapTimes.length > 1 ? Math.min(...gameState.lapTimes.slice(1)) : 0;
            ctx.font = "20px Arial";
            if (bestLap > 0) ctx.fillText(`Best Lap: ${bestLap.toFixed(2)}s`, canvas.width / 2, canvas.height / 2 + 30);
        }
    }

    /**
     * The main game loop, called for every frame.
     * @param {number} timestamp - The current time provided by requestAnimationFrame.
     */
    function gameLoop(timestamp) {
        if (!lastTime) lastTime = timestamp;
        const deltaTime = (timestamp - lastTime) / 1000;
        lastTime = timestamp;

        // --- Update ---
        updateGameMechanics(deltaTime);
        if (!gameState.gameOver) {
            car.update(deltaTime);
            soundManager.updateEngineSound(car.speed, car.maxSpeed);
        } else {
            soundManager.updateEngineSound(0, car.maxSpeed); // Silence engine when game is over
        }

        // --- Render ---
        ctx.fillStyle = "#6c8c5c"; // Clear canvas with grass color
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        track.draw(ctx);
        car.handleCollision(ctx, track); // Check for collision after track is drawn
        car.draw(ctx);
        updateUI();

        // Request the next frame
        requestAnimationFrame(gameLoop);
    }

    // Start the game
    requestAnimationFrame(gameLoop);
});
