// Enhanced Face Recognition Module with Better Detection
class FaceRecognition {
    constructor() {
        this.video = document.getElementById('faceVideo');
        this.canvas = document.getElementById('faceCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.stream = null;
        this.isRunning = false;
        this.detectionInterval = null;
        this.faceCount = 0;
        this.lastDetections = [];
        this.backendUrl = 'http://localhost:5000';
        
        // Camera settings
        this.currentCamera = 'user'; // 'user' for front, 'environment' for back
        this.availableCameras = [];
        
        // Face tracking and stabilization
        this.faceTracker = new Map(); // Track individual faces
        this.emotionHistory = new Map(); // Store emotion history for stability
        this.detectionStability = 3; // Number of consistent detections needed
        this.registeredFaces = this.loadRegisteredFaces();
        this.pendingRegistration = null; // {name:string, bbox:{x,y,width,height}}
        
        // Known users (you can add more people here)
        this.knownUsers = [
            { id: 1, name: 'Somya', registered: true },
            { id: 2, name: 'User2', registered: false },
            { id: 3, name: 'User3', registered: false }
        ];
        
        // Emotion mapping with emojis
        this.emotionEmojis = {
            happy: '😊',
            sad: '😢',
            angry: '😠',
            fearful: '😨',
            disgusted: '🤢',
            surprised: '😲',
            neutral: '😐'
        };
        
        this.emotionMessages = {
            happy: 'is happy',
            sad: 'is sad', 
            angry: 'is angry',
            fearful: 'is fearful',
            disgusted: 'is disgusted',
            surprised: 'is surprised',
            neutral: 'is neutral'
        };

        this.setupCameraControls();
        this.bindRegistrationUI();
        this.renderRegisteredFaces();
    }

    // ----- Registration UI -----
    bindRegistrationUI() {
        const registerBtn = document.getElementById('registerFace');
        const nameInput = document.getElementById('registerName');
        const canvas = this.canvas;

        if (registerBtn && nameInput) {
            registerBtn.addEventListener('click', () => {
                const name = (nameInput.value || '').trim();
                if (!name) {
                    AIVisionApp.showError('Enter a name before registering');
                    return;
                }
                AIVisionApp.showSuccess('Click on a face box to register');
                this.pendingRegistration = { name };
            });
        }

        // Enable click to pick a bbox for registration
        if (canvas) {
            canvas.style.pointerEvents = 'auto';
            canvas.addEventListener('click', (e) => {
                if (!this.pendingRegistration || !this.lastDetections?.length) return;
                const rect = canvas.getBoundingClientRect();
                const cx = e.clientX - rect.left;
                const cy = e.clientY - rect.top;
                const hit = this.hitTestFace(cx, cy, this.lastDetections);
                if (!hit) {
                    AIVisionApp.showError('No face at click position');
                    return;
                }
                this.saveRegisteredFace(this.pendingRegistration.name, hit.bbox);
                this.pendingRegistration = null;
                AIVisionApp.showSuccess('Face registered');
            });
        }

        // Delegated click handler for remove buttons
        const listContainer = document.getElementById('registeredFaces');
        if (listContainer) {
            listContainer.addEventListener('click', (event) => {
                const targetEl = event.target && event.target.closest ? event.target.closest('.unregister-btn') : null;
                if (!targetEl) return;
                const idAttr = targetEl.getAttribute('data-id');
                if (!idAttr) return;
                const id = Number(idAttr);
                this.registeredFaces = this.registeredFaces.filter(f => f.id !== id);
                localStorage.setItem('ai-vision-registered-faces', JSON.stringify(this.registeredFaces));
                this.renderRegisteredFaces();
                AIVisionApp.showSuccess('Face removed');
            });
        }
    }

    hitTestFace(px, py, faces) {
        for (const face of faces) {
            const b = face.bbox;
            if (px >= b.x && px <= b.x + b.width && py >= b.y && py <= b.y + b.height) {
                return face;
            }
        }
        return null;
    }

    loadRegisteredFaces() {
        try {
            const raw = localStorage.getItem('ai-vision-registered-faces');
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    }

    saveRegisteredFace(name, bbox) {
        const entry = { id: Date.now(), name, bbox };
        this.registeredFaces.push(entry);
        localStorage.setItem('ai-vision-registered-faces', JSON.stringify(this.registeredFaces));
        this.renderRegisteredFaces();
    }

    renderRegisteredFaces() {
        const container = document.getElementById('registeredFaces');
        if (!container) return;
        container.innerHTML = '';
        if (this.registeredFaces.length === 0) {
            container.innerHTML = '<p style="opacity:0.7;font-style:italic;">No registered faces yet</p>';
            return;
        }
        this.registeredFaces.forEach(f => {
            const div = document.createElement('div');
            div.className = 'detection-item';
            div.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;">
                <span>👤 ${f.name}</span>
                <button data-id="${f.id}" class="unregister-btn" style="border:none;background:#ef4444;color:#fff;padding:6px 10px;border-radius:8px;cursor:pointer;">Remove</button>
            </div>`;
            container.appendChild(div);
        });
        // Removal is handled via delegated listener in bindRegistrationUI
    }

    setupCameraControls() {
        // Create camera switch button
        const controlsDiv = document.querySelector('.controls');
        if (controlsDiv && !document.getElementById('switchCameraBtn')) {
            const switchBtn = document.createElement('button');
            switchBtn.id = 'switchCameraBtn';
            switchBtn.className = 'control-btn switch-btn';
            switchBtn.innerHTML = '🔄 Switch Camera';
            switchBtn.style.background = 'linear-gradient(135deg, #8b5cf6, #a855f7)';
            switchBtn.addEventListener('click', () => this.switchCamera());
            controlsDiv.appendChild(switchBtn);
        }
    }

    async getAvailableCameras() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            this.availableCameras = devices.filter(device => device.kind === 'videoinput');
            
            // Check if we have multiple cameras
            const switchBtn = document.getElementById('switchCameraBtn');
            if (switchBtn) {
                switchBtn.style.display = this.availableCameras.length > 1 ? 'block' : 'none';
            }
            
            console.log(`📹 Found ${this.availableCameras.length} camera(s)`);
        } catch (error) {
            console.error('Error enumerating cameras:', error);
        }
    }

    async switchCamera() {
        if (this.availableCameras.length <= 1) {
            AIVisionApp.showError('No additional cameras available');
            return;
        }

        try {
            // Switch between front and back camera
            this.currentCamera = this.currentCamera === 'user' ? 'environment' : 'user';
            
            AIVisionApp.showSuccess(`Switching to ${this.currentCamera === 'user' ? 'front' : 'back'} camera...`);
            
            // Stop current stream and restart with new camera
            if (this.isRunning) {
                await this.stopCamera();
                setTimeout(() => this.startCamera(), 500);
            }
        } catch (error) {
            console.error('Error switching camera:', error);
            AIVisionApp.showError('Failed to switch camera');
        }
    }

    async startCamera() {
        try {
            if (this.isRunning) return;
            
            AIVisionApp.showSuccess('Starting face recognition...');
            
            // Get available cameras first
            await this.getAvailableCameras();
            
            const constraints = {
                video: { 
                    width: { ideal: 640 }, 
                    height: { ideal: 480 },
                    facingMode: this.currentCamera
                }
            };

            this.stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.video.srcObject = this.stream;
            this.isRunning = true;
            
            this.video.onloadedmetadata = () => {
                this.setupCanvas();
                this.startDetection();
                console.log(`✅ Camera started successfully! (${this.currentCamera})`);
            };
            
        } catch (error) {
            console.error('Error starting camera:', error);
            // Try fallback without facingMode constraint
            if (error.name === 'OverconstrainedError') {
                try {
                    const fallbackConstraints = {
                        video: { 
                            width: { ideal: 640 }, 
                            height: { ideal: 480 }
                        }
                    };
                    this.stream = await navigator.mediaDevices.getUserMedia(fallbackConstraints);
                    this.video.srcObject = this.stream;
                    this.isRunning = true;
                    this.video.onloadedmetadata = () => {
                        this.setupCanvas();
                        this.startDetection();
                    };
                } catch (fallbackError) {
                    AIVisionApp.showError('Failed to access camera. Please check permissions.');
                }
            } else {
                AIVisionApp.showError('Failed to access camera. Please check permissions.');
            }
        }
    }

    stopCamera() {
        if (!this.isRunning) return;
        
        this.isRunning = false;
        
        if (this.detectionInterval) {
            clearInterval(this.detectionInterval);
            this.detectionInterval = null;
        }
        
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.stream = null;
        }
        
        this.video.srcObject = null;
        this.clearCanvas();
        this.resetCounters();
        
        // Clear tracking data
        this.faceTracker.clear();
        this.emotionHistory.clear();
        
        AIVisionApp.showSuccess('Camera stopped');
    }

    setupCanvas() {
        this.canvas.width = this.video.videoWidth;
        this.canvas.height = this.video.videoHeight;
        this.canvas.style.width = '100%';
        this.canvas.style.height = '100%';
        console.log('📐 Canvas setup:', this.canvas.width, 'x', this.canvas.height);
    }

    startDetection() {
        if (!this.isRunning) return;
        
        console.log('🔍 Starting face detection...');
        // Slower detection for more stability
        this.detectionInterval = setInterval(async () => {
            await this.detectFaces();
        }, 2000); // Every 2 seconds for more stable results
    }

    async detectFaces() {
        if (!this.isRunning || this.video.videoWidth === 0 || this.video.videoHeight === 0) {
            return;
        }

        try {
            // Capture current frame from video
            const canvas = document.createElement('canvas');
            canvas.width = this.video.videoWidth;
            canvas.height = this.video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(this.video, 0, 0, canvas.width, canvas.height);
            
            // Convert to base64
            const imageData = canvas.toDataURL('image/jpeg', 0.8);
            
            // Send to backend for detection
            const response = await fetch(`${this.backendUrl}/api/detect/faces`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    image: imageData
                })
            });

            if (!response.ok) {
                throw new Error(`Backend error: ${response.status}`);
            }

            const result = await response.json();

            // Process and stabilize detections
            const stabilizedFaces = this.stabilizeDetections(result.faces || []);

            // Keep a copy for hit testing on registration
            this.lastDetections = stabilizedFaces;
            
            // Clear canvas and draw new detections
            this.clearCanvas();
            
            if (stabilizedFaces.length > 0) {
                // Label faces using registered faces IoU
                const labeled = this.labelDetections(stabilizedFaces);
                this.drawDetections(labeled);
                this.updateFaceCount(labeled.length);
                this.processEmotions(labeled);
                
                console.log('👥 Detected', stabilizedFaces.length, 'faces');
            } else {
                this.updateFaceCount(0);
                console.log('👤 No faces detected');
            }
            
        } catch (error) {
            console.error('❌ Detection error:', error);
            
            if (error.message.includes('Failed to fetch')) {
                console.error('🔗 Backend connection failed. Make sure backend is running on http://localhost:5000');
            }
        }
    }

    stabilizeDetections(faces) {
        const stabilizedFaces = [];
        
        faces.forEach((face, index) => {
            const faceId = `face_${index}`;
            
            // Initialize emotion history if not exists
            if (!this.emotionHistory.has(faceId)) {
                this.emotionHistory.set(faceId, []);
            }
            
            // Add current emotion to history
            const history = this.emotionHistory.get(faceId);
            history.push(face.emotion);
            
            // Keep only last 5 detections for stability
            if (history.length > 5) {
                history.shift();
            }
            
            // Get most common emotion from recent history
            const stableEmotion = this.getMostCommonEmotion(history);
            
            // Assign user name based on face position/index
            const userName = this.assignUserName(index);
            
            stabilizedFaces.push({
                ...face,
                emotion: stableEmotion,
                name: userName,
                id: faceId
            });
        });
        
        return stabilizedFaces;
    }

    getMostCommonEmotion(emotions) {
        if (emotions.length === 0) return 'neutral';
        
        const counts = {};
        emotions.forEach(emotion => {
            counts[emotion] = (counts[emotion] || 0) + 1;
        });
        
        return Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b);
    }

    assignUserName(faceIndex) {
        // First face gets "Somya", others get User2, User3, etc.
        if (faceIndex === 0) {
            return 'Somya';
        } else {
            return `User${faceIndex + 1}`;
        }
    }

    drawDetections(faces) {
        const ctx = this.ctx;
        
        faces.forEach((face, index) => {
            const bbox = face.bbox;
            const userName = face.name || 'Unknown';
            
            // Different colors for different users
            const colors = ['#667eea', '#f093fb', '#4ade80', '#fbbf24', '#ef4444'];
            const userColor = colors[index % colors.length];
            
            // Draw bounding box
            ctx.strokeStyle = userColor;
            ctx.lineWidth = 3;
            ctx.strokeRect(bbox.x, bbox.y, bbox.width, bbox.height);
            
            // Draw background for text
            ctx.fillStyle = userColor + 'CC'; // Add transparency
            const textHeight = 35;
            ctx.fillRect(bbox.x, bbox.y - textHeight, Math.max(bbox.width, 180), textHeight);
            
            // Get emotion info
            const emotion = face.emotion || 'neutral';
            const emoji = this.emotionEmojis[emotion];
            const message = `${userName} ${this.emotionMessages[emotion]}`;
            
            // Draw emotion text with emoji
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 16px Arial';
            ctx.fillText(`${emoji} ${message}`, bbox.x + 5, bbox.y - 10);
            
            // Draw confidence score
            ctx.font = '12px Arial';
            ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            const confidence = Math.round((face.confidence || 0.75) * 100);
            ctx.fillText(`${confidence}%`, bbox.x + bbox.width - 40, bbox.y - 15);
        });
    }

    // ----- Labeling via IoU -----
    labelDetections(faces) {
        if (!this.registeredFaces.length) return faces;
        return faces.map(face => {
            const match = this.findBestMatch(face.bbox);
            if (match) {
                return { ...face, name: match.name };
            }
            return face;
        });
    }

    findBestMatch(bbox) {
        let best = null;
        let bestIou = 0;
        for (const reg of this.registeredFaces) {
            const iou = this.computeIoU(bbox, reg.bbox);
            if (iou > 0.3 && iou > bestIou) { // threshold
                bestIou = iou;
                best = reg;
            }
        }
        return best;
    }

    computeIoU(a, b) {
        const x1 = Math.max(a.x, b.x);
        const y1 = Math.max(a.y, b.y);
        const x2 = Math.min(a.x + a.width, b.x + b.width);
        const y2 = Math.min(a.y + a.height, b.y + b.height);
        const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
        const areaA = a.width * a.height;
        const areaB = b.width * b.height;
        const union = areaA + areaB - inter;
        if (union <= 0) return 0;
        return inter / union;
    }

    processEmotions(faces) {
        faces.forEach((face, index) => {
            const emotion = face.emotion || 'neutral';
            const confidence = Math.round((face.confidence || 0.75) * 100);
            const emoji = this.emotionEmojis[emotion];
            const userName = face.name || 'Unknown';
            
            // Add to log with user name
            const logItem = AIVisionApp.createDetectionItem(
                `${emoji} ${userName} ${this.emotionMessages[emotion]} (${confidence}%)`,
                `emotion-${emotion}`
            );
            AIVisionApp.addToLog('faceResults', logItem);
        });
    }

    updateFaceCount(count) {
        this.faceCount = count;
        AIVisionApp.updateCounter('faceCount', count);
        
        // Add count update to log
        if (count !== this.lastFaceCount) {
            let message;
            if (count === 0) {
                message = 'No faces detected';
            } else if (count === 1) {
                message = '1 person detected';
            } else {
                message = `${count} people detected`;
            }
            
            const logItem = AIVisionApp.createDetectionItem(message, 'count-update');
            AIVisionApp.addToLog('faceResults', logItem);
            this.lastFaceCount = count;
        }
    }

    clearCanvas() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    resetCounters() {
        this.faceCount = 0;
        this.lastFaceCount = -1;
        AIVisionApp.updateCounter('faceCount', 0);
        
        // Clear log
        const resultsDiv = document.getElementById('faceResults');
        if (resultsDiv) {
            resultsDiv.innerHTML = '<p style="opacity: 0.7; font-style: italic;">Detection log will appear here...</p>';
        }
    }

    // Public methods for external access
    isActive() {
        return this.isRunning;
    }

    getCurrentCount() {
        return this.faceCount;
    }

    // Method to register new users
    registerUser(name) {
        const newUser = {
            id: this.knownUsers.length + 1,
            name: name,
            registered: true
        };
        this.knownUsers.push(newUser);
        console.log(`✅ Registered new user: ${name}`);
        return newUser;
    }
}

// Initialize face recognition when page loads
document.addEventListener('DOMContentLoaded', () => {
    window.faceRecognition = new FaceRecognition();
    
    // Test backend connection
    fetch('http://localhost:5000/api/health')
        .then(response => response.json())
        .then(data => {
            console.log('✅ Backend connected:', data.message);
        })
        .catch(error => {
            console.error('❌ Backend connection failed:', error);
            console.log('🔧 Make sure to start the backend server: python app-simple.py');
        });
});

// Handle window resize
window.addEventListener('resize', () => {
    if (window.faceRecognition && window.faceRecognition.isActive()) {
        setTimeout(() => {
            window.faceRecognition.setupCanvas();
        }, 100);
    }
});