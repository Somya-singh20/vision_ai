// Main Application Controller
class AIVisionApp {
    constructor() {
        this.currentSection = 'landing';
        this.isModelLoading = false;
        this.init();
    }

    init() {
        this.bindEvents();
        this.initTheme();
        this.showLoading('Initializing AI Vision App...');
        this.loadModels().then(() => {
            this.hideLoading();
        }).catch(error => {
            console.error('Failed to initialize:', error);
            this.hideLoading();
        });
    }

    bindEvents() {
        // Navigation events
        document.getElementById('faceRecognitionBtn').addEventListener('click', () => {
            this.showSection('face');
        });

        document.getElementById('objectDetectionBtn').addEventListener('click', () => {
            this.showSection('object');
        });

        // Gesture navigation
        const gestureBtn = document.getElementById('gestureRecognitionBtn');
        if (gestureBtn) {
            gestureBtn.addEventListener('click', () => {
                // Ensure other detectors are stopped so only hands run
                window.faceRecognition?.stopCamera();
                window.objectDetection?.stopCamera();
                // Clear other canvases and counters
                try { window.objectDetection?.clearCanvas(); window.objectDetection?.resetCounters(); } catch {}
                try { window.faceRecognition?.clearCanvas(); window.faceRecognition?.resetCounters(); } catch {}
                this.showSection('gesture');
            });
        }

        document.getElementById('backFromFace').addEventListener('click', () => {
            this.showSection('landing');
            window.faceRecognition?.stopCamera();
        });

        document.getElementById('backFromObject').addEventListener('click', () => {
            this.showSection('landing');
            window.objectDetection?.stopCamera();
        });

        const backFromGesture = document.getElementById('backFromGesture');
        if (backFromGesture) {
            backFromGesture.addEventListener('click', () => {
                this.showSection('landing');
                window.gestureRecognition?.stopCamera();
            });
        }

        // Face recognition controls
        document.getElementById('startFaceCamera').addEventListener('click', () => {
            window.faceRecognition?.startCamera();
        });

        document.getElementById('stopFaceCamera').addEventListener('click', () => {
            window.faceRecognition?.stopCamera();
        });

        // Object detection controls
        document.getElementById('startObjectCamera').addEventListener('click', () => {
            window.objectDetection?.startCamera();
        });

        document.getElementById('stopObjectCamera').addEventListener('click', () => {
            window.objectDetection?.stopCamera();
        });

        // Gesture controls
        const startGesture = document.getElementById('startGestureCamera');
        const stopGesture = document.getElementById('stopGestureCamera');
        if (startGesture) startGesture.addEventListener('click', () => window.gestureRecognition?.startCamera());
        if (stopGesture) stopGesture.addEventListener('click', () => window.gestureRecognition?.stopCamera());

        // Theme toggle
        const toggle = document.getElementById('themeToggle');
        if (toggle) {
            toggle.addEventListener('click', () => this.toggleTheme());
        }
        // Footer year
        const yearEl = document.getElementById('year');
        if (yearEl) yearEl.textContent = new Date().getFullYear();
    }

    initTheme() {
        const saved = localStorage.getItem('ai-vision-theme');
        const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
        const theme = saved || (prefersLight ? 'light' : 'dark');
        document.documentElement.classList.toggle('theme-light', theme === 'light');
        this.updateThemeMeta(theme);
    }

    toggleTheme() {
        const isLight = document.documentElement.classList.toggle('theme-light');
        const theme = isLight ? 'light' : 'dark';
        localStorage.setItem('ai-vision-theme', theme);
        this.updateThemeMeta(theme);
    }

    updateThemeMeta(theme) {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', theme === 'light' ? '#f5f7fb' : '#0f0f23');
    }

    showSection(section) {
        // Hide all sections
        document.getElementById('landingPage').classList.add('hidden');
        document.getElementById('faceSection').classList.add('hidden');
        document.getElementById('objectSection').classList.add('hidden');
        const gesture = document.getElementById('gestureSection');
        if (gesture) gesture.classList.add('hidden');

        // Show selected section with animation
        const targetSection = section === 'landing' ? 'landingPage' : 
                             section === 'face' ? 'faceSection' :
                             section === 'object' ? 'objectSection' : 'gestureSection';
        
        setTimeout(() => {
            document.getElementById(targetSection).classList.remove('hidden');
            this.currentSection = section;
        }, 100);
    }

    showLoading(message = 'Loading...') {
        const overlay = document.getElementById('loadingOverlay');
        const text = overlay.querySelector('p');
        text.textContent = message;
        overlay.classList.remove('hidden');
        this.isModelLoading = true;
    }

    hideLoading() {
        document.getElementById('loadingOverlay').classList.add('hidden');
        this.isModelLoading = false;
    }

    async loadModels() {
        try {
            // Load face-api.js models
            this.showLoading('Loading Face Detection Models...');
            await this.loadFaceModels();
            
            // Load COCO-SSD model for object detection
            this.showLoading('Loading Object Detection Models...');
            await this.loadObjectModels();
            
            console.log('All models loaded successfully');
        } catch (error) {
            console.error('Error loading models:', error);
            throw error;
        }
    }

    async loadFaceModels() {
        // Guard if face-api didn't load (offline or CDN blocked)
        if (!window.faceapi) {
            console.warn('face-api.js not available; skipping face model load');
            return;
        }

        const MODEL_URL = 'https://cdnjs.cloudflare.com/ajax/libs/face-api.js/0.22.2/models';
        await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
            faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
            faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL)
        ]);
        console.log('Face models loaded');
    }

    async loadObjectModels() {
        // COCO-SSD model will be loaded in objectDetection.js
        // This is a placeholder for consistency
        console.log('Object detection models ready');
    }

    // Utility methods
    static formatTimestamp() {
        return new Date().toLocaleTimeString();
    }

    static createDetectionItem(text, type = 'default') {
        const item = document.createElement('div');
        item.className = `detection-item ${type}`;
        item.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <span>${text}</span>
                <small style="opacity: 0.7;">${this.formatTimestamp()}</small>
            </div>
        `;
        return item;
    }

    static updateCounter(elementId, count) {
        const element = document.getElementById(elementId);
        if (element) {
            element.textContent = count;
            element.style.animation = 'none';
            element.offsetHeight; // Trigger reflow
            element.style.animation = 'countUp 0.5s ease-out';
        }
    }

    static addToLog(logId, item) {
        const log = document.getElementById(logId);
        if (log) {
            log.insertBefore(item, log.firstChild);
            // Keep only the last 10 items
            while (log.children.length > 10) {
                log.removeChild(log.lastChild);
            }
        }
    }

    static showError(message) {
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: linear-gradient(135deg, #ef4444, #dc2626);
            color: white;
            padding: 15px 20px;
            border-radius: 10px;
            box-shadow: 0 4px 20px rgba(239, 68, 68, 0.3);
            z-index: 1001;
            animation: slideInRight 0.3s ease-out;
        `;
        errorDiv.textContent = message;
        document.body.appendChild(errorDiv);

        setTimeout(() => {
            errorDiv.remove();
        }, 5000);
    }

    static showSuccess(message) {
        const successDiv = document.createElement('div');
        successDiv.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: linear-gradient(135deg, #4ade80, #22c55e);
            color: white;
            padding: 15px 20px;
            border-radius: 10px;
            box-shadow: 0 4px 20px rgba(74, 222, 128, 0.3);
            z-index: 1001;
            animation: slideInRight 0.3s ease-out;
        `;
        successDiv.textContent = message;
        document.body.appendChild(successDiv);

        setTimeout(() => {
            successDiv.remove();
        }, 3000);
    }
}

// Add CSS animations
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInRight {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
`;
document.head.appendChild(style);

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.aiVisionApp = new AIVisionApp();
});