// Enhanced Object Detection Module with Better Accuracy
class ObjectDetection {
    constructor() {
        this.video = document.getElementById('objectVideo');
        this.canvas = document.getElementById('objectCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.stream = null;
        this.isRunning = false;
        this.detectionInterval = null;
        this.model = null; // unused (reverting to backend)
        this.objectCount = 0;
        this.lastObjectCount = -1;
        this.detectedObjects = new Set();
        this.backendUrl = 'http://localhost:5000'; // kept for health checks only
        
        // Camera settings
        this.currentCamera = 'environment'; // Default to back camera for objects
        this.availableCameras = [];
        
        // Object detection stability
        this.objectHistory = new Map(); // Track object consistency
        this.detectionThreshold = 0.6; // start slightly lower to ensure visibility
        this.consistencyRequired = 2; // Number of consistent detections
        
        // Keep for UI coloring only
        this.commonObjects = [];
        
        // Object colors for different categories
        this.objectColors = {
            person: '#667eea',
            furniture: '#f093fb',
            electronics: '#4ade80', 
            food: '#fbbf24',
            accessories: '#ef4444',
            default: '#8b5cf6'
        };

        this.objectCategories = {
            'person': 'person',
            'chair': 'furniture', 'dining table': 'furniture', 'couch': 'furniture', 'bed': 'furniture', 'toilet': 'furniture',
            'tv': 'electronics', 'laptop': 'electronics', 'mouse': 'electronics', 'remote': 'electronics', 'keyboard': 'electronics', 'cell phone': 'electronics',
            'bottle': 'food', 'wine glass': 'food', 'cup': 'food', 'fork': 'food', 'knife': 'food', 'spoon': 'food', 'bowl': 'food',
            'banana': 'food', 'apple': 'food', 'sandwich': 'food', 'orange': 'food', 'broccoli': 'food', 'carrot': 'food',
            'backpack': 'accessories', 'umbrella': 'accessories', 'handbag': 'accessories', 'tie': 'accessories', 'suitcase': 'accessories',
            'book': 'accessories', 'clock': 'accessories', 'vase': 'accessories', 'scissors': 'accessories', 'teddy bear': 'accessories'
        };
        
        this.setupCameraControls();
    }

    // removed coco-ssd loading; using backend again

    setupCameraControls() {
        // Create camera switch button for object detection
        const controlsDiv = document.querySelector('#objectSection .controls');
        if (controlsDiv && !document.getElementById('switchObjectCameraBtn')) {
            const switchBtn = document.createElement('button');
            switchBtn.id = 'switchObjectCameraBtn';
            switchBtn.className = 'control-btn switch-btn';
            switchBtn.innerHTML = '📷 Switch Camera';
            switchBtn.style.background = 'linear-gradient(135deg, #f97316, #ea580c)';
            switchBtn.addEventListener('click', () => this.switchCamera());
            controlsDiv.appendChild(switchBtn);
        }
    }

    async getAvailableCameras() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            this.availableCameras = devices.filter(device => device.kind === 'videoinput');
            
            const switchBtn = document.getElementById('switchObjectCameraBtn');
            if (switchBtn) {
                switchBtn.style.display = this.availableCameras.length > 1 ? 'block' : 'none';
            }
            
            console.log(`📹 Found ${this.availableCameras.length} camera(s) for object detection`);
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
            this.currentCamera = this.currentCamera === 'user' ? 'environment' : 'user';
            
            AIVisionApp.showSuccess(`Switching to ${this.currentCamera === 'user' ? 'front' : 'back'} camera...`);
            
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
            // no model load needed for backend flow
            
            AIVisionApp.showSuccess('Starting object detection...');
            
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
                console.log(`✅ Object detection camera started! (${this.currentCamera})`);
            };
            
        } catch (error) {
            console.error('Error starting camera:', error);
            // Try fallback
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
        this.objectHistory.clear();
        
        AIVisionApp.showSuccess('Object detection stopped');
    }

    setupCanvas() {
        this.canvas.width = this.video.videoWidth;
        this.canvas.height = this.video.videoHeight;
        this.canvas.style.width = '100%';
        this.canvas.style.height = '100%';
    }

    startDetection() {
        if (!this.isRunning) return;
        
        console.log('🔍 Starting object detection...');
        // Use interval like before
        this.detectionInterval = setInterval(async () => {
            await this.detectObjects();
        }, 2000);
    }

    async detectObjects() {
        if (!this.isRunning || this.video.videoWidth === 0 || this.video.videoHeight === 0) {
            return;
        }

        try {
            // Capture current frame and send to backend
            const canvas = document.createElement('canvas');
            canvas.width = this.video.videoWidth;
            canvas.height = this.video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(this.video, 0, 0, canvas.width, canvas.height);
            const imageData = canvas.toDataURL('image/jpeg', 0.8);
            const response = await fetch(`${this.backendUrl}/api/detect/objects`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: imageData })
            });
            if (!response.ok) throw new Error(`Backend error: ${response.status}`);
            const result = await response.json();
            const filteredObjects = (result.objects || []);
            
            this.clearCanvas();
            
            if (filteredObjects.length > 0) {
                this.drawDetections(filteredObjects);
                this.updateObjectCount(filteredObjects.length);
                this.processDetections(filteredObjects);
                
                console.log('📦 Detected', filteredObjects.length, 'objects:',
                    filteredObjects.map(obj => `${obj.class}(${Math.round(obj.confidence*100)}%)`).join(', '));
            } else {
                this.updateObjectCount(0);
                console.log('📦 No objects detected');
            }
            
        } catch (error) {
            console.error('❌ Object detection error:', error);
        }
    }

    // removed stabilization for backend simple flow

    isStableBBox(history) {
        if (history.length < 2) return false;
        // ensure boxes don't jump around: average IoU among last boxes > 0.2
        let iouSum = 0, pairs = 0;
        for (let i = 1; i < history.length; i++) {
            iouSum += this.iouArray(history[i-1].bbox, history[i].bbox);
            pairs++;
        }
        const avg = iouSum / Math.max(1, pairs);
        return avg >= 0.2;
    }

    iouArray(a, b) {
        const ax2 = a[0] + a[2], ay2 = a[1] + a[3];
        const bx2 = b[0] + b[2], by2 = b[1] + b[3];
        const x1 = Math.max(a[0], b[0]);
        const y1 = Math.max(a[1], b[1]);
        const x2 = Math.min(ax2, bx2);
        const y2 = Math.min(ay2, by2);
        const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
        const areaA = a[2] * a[3];
        const areaB = b[2] * b[3];
        const union = areaA + areaB - inter;
        if (union <= 0) return 0;
        return inter / union;
    }

    drawDetections(objects) {
        const ctx = this.ctx;
        
        objects.forEach((obj, index) => {
            const [x, y, width, height] = obj.bbox;
            const objectClass = obj.class;
            const confidence = Math.round(obj.confidence * 100);
            
            // Get color based on category
            const category = this.objectCategories[objectClass] || 'default';
            const color = this.objectColors[category] || this.objectColors.default;
            
            // Draw bounding box
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.strokeRect(x, y, width, height);
            
            // Draw label background
            const labelText = `${objectClass}`;
            const confidenceText = `${confidence}%`;
            ctx.font = 'bold 14px Arial';
            const textWidth = ctx.measureText(labelText).width;
            
            ctx.fillStyle = color + 'DD'; // Semi-transparent
            ctx.fillRect(x, y - 50, Math.max(textWidth + 60, 120), 50);
            
            // Draw object name
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 16px Arial';
            ctx.fillText(labelText, x + 5, y - 25);
            
            // Draw confidence
            ctx.font = '12px Arial';
            ctx.fillText(confidenceText, x + 5, y - 8);
            
            // Draw object icon
            const icon = this.getObjectIcon(objectClass);
            ctx.font = '20px Arial';
            ctx.fillText(icon, x + textWidth + 15, y - 20);
        });
    }

    getObjectIcon(objectClass) {
        const icons = {
            person: '👤',
            chair: '🪑', 'dining table': '🍽️', 'couch': '🛋️', 'bed': '🛏️', 'toilet': '🚽',
            tv: '📺', laptop: '💻', mouse: '🖱️', remote: '📱', keyboard: '⌨️', 'cell phone': '📱',
            book: '📚', clock: '🕐', vase: '🏺', scissors: '✂️', 'teddy bear': '🧸',
            bottle: '🍼', 'wine glass': '🍷', cup: '☕', fork: '🍴', knife: '🔪', spoon: '🥄', bowl: '🍜',
            banana: '🍌', apple: '🍎', sandwich: '🥪', orange: '🍊', broccoli: '🥦', carrot: '🥕',
            backpack: '🎒', umbrella: '☂️', handbag: '👜', tie: '👔', suitcase: '🧳',
            default: '📦'
        };
        return icons[objectClass] || icons.default;
    }

    processDetections(objects) {
        const currentObjects = new Set();
        
        objects.forEach(obj => {
            const objectClass = obj.class;
            const confidence = Math.round(obj.confidence * 100);
            
            currentObjects.add(objectClass);
            
            // Add to log only if high confidence and not recently logged
            if (confidence > 80 && !this.detectedObjects.has(objectClass)) {
                const icon = this.getObjectIcon(objectClass);
                const logItem = AIVisionApp.createDetectionItem(
                    `${icon} ${objectClass} detected (${confidence}%)`,
                    'object-detected'
                );
                AIVisionApp.addToLog('objectResults', logItem);
            }
        });
        
        // Update detected objects set
        this.detectedObjects = currentObjects;
        
        // Clean up objects that are no longer detected
        setTimeout(() => {
            for (const obj of this.detectedObjects) {
                if (!currentObjects.has(obj)) {
                    this.detectedObjects.delete(obj);
                }
            }
        }, 5000); // Remove after 5 seconds of not being detected
    }

    updateObjectCount(count) {
        this.objectCount = count;
        AIVisionApp.updateCounter('objectCount', count);
        
        // Add count update to log
        if (count !== this.lastObjectCount) {
            let message;
            if (count === 0) {
                message = 'No objects detected';
            } else if (count === 1) {
                message = '1 object detected';
            } else {
                message = `${count} objects detected`;
            }
            
            const logItem = AIVisionApp.createDetectionItem(message, 'count-update');
            AIVisionApp.addToLog('objectResults', logItem);
            this.lastObjectCount = count;
        }
    }

    clearCanvas() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    resetCounters() {
        this.objectCount = 0;
        this.lastObjectCount = -1;
        this.detectedObjects.clear();
        this.objectHistory.clear();
        AIVisionApp.updateCounter('objectCount', 0);
        
        // Clear log
        const resultsDiv = document.getElementById('objectResults');
        if (resultsDiv) {
            resultsDiv.innerHTML = '<p style="opacity: 0.7; font-style: italic;">Detection log will appear here...</p>';
        }
    }

    // Public methods
    isActive() {
        return this.isRunning;
    }

    getCurrentCount() {
        return this.objectCount;
    }

    getDetectedObjects() {
        return Array.from(this.detectedObjects);
    }

    // Method to adjust detection sensitivity
    setDetectionThreshold(threshold) {
        this.detectionThreshold = Math.max(0.5, Math.min(0.9, threshold));
        console.log(`🎯 Detection threshold set to ${this.detectionThreshold}`);
    }

    // Method to get detection statistics
    getDetectionStats() {
        return {
            currentObjects: Array.from(this.detectedObjects),
            objectCount: this.objectCount,
            detectionThreshold: this.detectionThreshold,
            historySize: this.objectHistory.size
        };
    }
}

// Initialize object detection when page loads
document.addEventListener('DOMContentLoaded', () => {
    window.objectDetection = new ObjectDetection();
    
    // Test backend connection for object detection
    fetch('http://localhost:5000/api/health')
        .then(response => response.json())
        .then(data => {
            console.log('✅ Object detection backend connected:', data.message);
        })
        .catch(error => {
            console.error('❌ Object detection backend connection failed:', error);
        });
});