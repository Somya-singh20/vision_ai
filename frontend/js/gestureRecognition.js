// Gesture Recognition using MediaPipe Hands
class GestureRecognition {
    constructor() {
        this.video = document.getElementById('gestureVideo');
        this.canvas = document.getElementById('gestureCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.stream = null;
        this.isRunning = false;
        this.hands = null;
        this.camera = null;
        this.lastFingerCount = 0;
        this.initHands();
        // Smoothing buffer for finger counts
        this.countHistory = [];
        this.historySize = 5;
        // Debounce acceptance of new counts
        this.candidateCount = 0;
        this.consecutiveSameFrames = 0;
        this.requiredStableFrames = 3;
    }

    initHands() {
        if (!window.Hands) {
            console.error('MediaPipe Hands not loaded');
            return;
        }
        this.hands = new Hands({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
        this.hands.setOptions({
            selfieMode: true,
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.65,
            minTrackingConfidence: 0.7
        });
        this.hands.onResults((results) => this.onResults(results));
    }

    async startCamera() {
        try {
            if (this.isRunning) return;
            const constraints = { video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' } };
            this.stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.video.srcObject = this.stream;
            this.isRunning = true;

            this.video.onloadedmetadata = () => {
                this.setupCanvas();
                // Use MediaPipe camera utils
                if (window.Camera) {
                    this.camera = new Camera(this.video, {
                        onFrame: async () => {
                            await this.hands.send({ image: this.video });
                        },
                        width: this.video.videoWidth,
                        height: this.video.videoHeight
                    });
                    this.camera.start();
                }
            };
        } catch (e) {
            console.error('Gesture camera error', e);
            AIVisionApp.showError('Failed to access camera');
        }
    }

    stopCamera() {
        if (!this.isRunning) return;
        this.isRunning = false;
        if (this.camera) { try { this.camera.stop(); } catch {} this.camera = null; }
        if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
        this.video.srcObject = null;
        this.clearCanvas();
        AIVisionApp.updateCounter('fingerCount', 0);
        const resultsDiv = document.getElementById('gestureResults');
        if (resultsDiv) resultsDiv.innerHTML = '<p style="opacity:0.7;font-style:italic;">Detection log will appear here...</p>';
        AIVisionApp.showSuccess('Gesture camera stopped');
    }

    setupCanvas() {
        this.canvas.width = this.video.videoWidth;
        this.canvas.height = this.video.videoHeight;
        this.canvas.style.width = '100%';
        this.canvas.style.height = '100%';
    }

    clearCanvas() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    onResults(results) {
        this.clearCanvas();
        if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
            AIVisionApp.updateCounter('fingerCount', 0);
            return;
        }
        let total = 0;
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const landmarks = results.multiHandLandmarks[i];
            const handedness = results.multiHandedness && results.multiHandedness[i] ? results.multiHandedness[i].label : 'Right';
            // Only process right hand to match UI label
            if (handedness !== 'Right') continue;
            this.drawHand(landmarks);
            total += this.countRaisedFingers(landmarks, handedness);
            this.drawBoundingBox(landmarks);
        }
        if (total !== this.lastFingerCount) {
            AIVisionApp.updateCounter('fingerCount', total);
            const item = AIVisionApp.createDetectionItem(`✋ ${total} finger(s) detected`, 'gesture');
            AIVisionApp.addToLog('gestureResults', item);
            this.lastFingerCount = total;
        }
    }

    drawHand(landmarks) {
        const c = this.ctx;
        c.strokeStyle = '#22c55e';
        c.fillStyle = '#22c55e';
        c.lineWidth = 3;
        // Use mediapipe drawing utils if available
        if (window.drawConnectors && window.drawLandmarks) {
            const scaled = landmarks.map(p => ({ x: p.x * this.canvas.width, y: p.y * this.canvas.height }));
            drawLandmarks(c, scaled, { color: '#22c55e', lineWidth: 1, radius: 2 });
        } else {
            for (const p of landmarks) {
                c.beginPath();
                c.arc(p.x * this.canvas.width, p.y * this.canvas.height, 3, 0, Math.PI * 2);
                c.fill();
            }
        }
    }

    drawBoundingBox(landmarks) {
        const xs = landmarks.map(p => p.x * this.canvas.width);
        const ys = landmarks.map(p => p.y * this.canvas.height);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        this.ctx.strokeStyle = '#8b5cf6';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(minX - 6, minY - 6, (maxX - minX) + 12, (maxY - minY) + 12);
    }

    countRaisedFingers(landmarks, handedness = 'Right') {
        // Based on y-coordinate for all except thumb; assumes upright hand facing camera
        const idx = {
            wrist: 0,
            thumb_tip: 4, thumb_ip: 3,
            index_mcp: 5, index_tip: 8,
            middle_mcp: 9, middle_tip: 12,
            ring_mcp: 13, ring_tip: 16,
            pinky_mcp: 17, pinky_tip: 20
        };

        const up = (tip, mcp) => (landmarks[tip].y < landmarks[mcp].y) ? 1 : 0;
        // Thumb: use handedness-aware x comparison in selfie mode
        let thumbUp = 0;
        if (handedness === 'Right') {
            thumbUp = landmarks[idx.thumb_tip].x < landmarks[idx.thumb_ip].x ? 1 : 0;
        } else {
            thumbUp = landmarks[idx.thumb_tip].x > landmarks[idx.thumb_ip].x ? 1 : 0;
        }
        const indexUp = up(idx.index_tip, idx.index_mcp);
        const middleUp = up(idx.middle_tip, idx.middle_mcp);
        const ringUp = up(idx.ring_tip, idx.ring_mcp);
        const pinkyUp = up(idx.pinky_tip, idx.pinky_mcp);
        return thumbUp + indexUp + middleUp + ringUp + pinkyUp;
    }
}
// UI and event bindings for gesture recognition

function showGestureSection() {
    document.getElementById('landingPage').classList.add('hidden');
    document.getElementById('gestureSection').classList.remove('hidden');
}

function hideGestureSection() {
    document.getElementById('gestureSection').classList.add('hidden');
    document.getElementById('landingPage').classList.remove('hidden');
    if (window.gestureRecognition && window.gestureRecognition.isRunning) {
        window.gestureRecognition.stopCamera();
    }
}

// Button event bindings
document.addEventListener('DOMContentLoaded', () => {
    // Show gesture section from landing page
    const gestureBtn = document.getElementById('gestureRecognitionBtn');
    if (gestureBtn) {
        gestureBtn.addEventListener('click', showGestureSection);
    }

    // Back button in gesture section
    const backBtn = document.getElementById('backFromGesture');
    if (backBtn) {
        backBtn.addEventListener('click', hideGestureSection);
    }

    // Start/Stop camera buttons
    const startBtn = document.getElementById('startGestureCamera');
    const stopBtn = document.getElementById('stopGestureCamera');
    if (startBtn) {
        startBtn.addEventListener('click', () => {
            if (window.gestureRecognition) window.gestureRecognition.startCamera();
        });
    }
    if (stopBtn) {
        stopBtn.addEventListener('click', () => {
            if (window.gestureRecognition) window.gestureRecognition.stopCamera();
        });
    }
});

// Display finger count and log results
GestureRecognition.prototype.onResults = function(results) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    let totalFingers = 0;
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const landmarks = results.multiHandLandmarks[i];
            const handedness = (results.multiHandedness && results.multiHandedness[i]) ? results.multiHandedness[i].label : 'Right';
            this.drawHand(landmarks);
            this.drawBoundingBox(landmarks);
            totalFingers += this.countRaisedFingers(landmarks, handedness);
        }
    }

    // Smooth the count using a rolling median to avoid rapid flicker
    this.countHistory.push(totalFingers);
    if (this.countHistory.length > this.historySize) this.countHistory.shift();
    const sorted = [...this.countHistory].sort((a,b)=>a-b);
    const median = sorted[Math.floor(sorted.length/2)];

    // Debounce: require N consecutive frames of the same median before committing
    if (median === this.candidateCount) {
        this.consecutiveSameFrames += 1;
    } else {
        this.candidateCount = median;
        this.consecutiveSameFrames = 1;
    }

    if (this.consecutiveSameFrames >= this.requiredStableFrames && this.lastFingerCount !== this.candidateCount) {
        const stable = this.candidateCount;
        const el = document.getElementById('fingerCount');
        if (el) {
            el.textContent = stable;
            el.classList.remove('pop');
            void el.offsetWidth; // trigger reflow
            el.classList.add('pop');
        }
        const log = document.getElementById('gestureResults');
        if (log) {
            const time = new Date().toLocaleTimeString();
            const entry = document.createElement('div');
            entry.className = 'gesture-log-entry';
            entry.textContent = `[${time}] Hands: ${stable} finger${stable === 1 ? '' : 's'} raised (combined)`;
            log.prepend(entry);
            while (log.childNodes.length > 10) log.removeChild(log.lastChild);
        }
        this.lastFingerCount = stable;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    window.gestureRecognition = new GestureRecognition();
});


