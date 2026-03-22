// WebSocket Connection
let ws = null;
let audioContext = null;
let audioSource = null;
let gainNode = null;

// Audio State
let isAudioPlaying = false;

// GPS Data
let gpsData = {
    lat: 0,
    lng: 0,
    sats: 0,
    fix: false
};

// Canvas for visualization
let canvas = null;
let canvasCtx = null;
let analyser = null;

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    canvas = document.getElementById('canvas');
    canvasCtx = canvas.getContext('2d');
    addLog('System initialized', 'info');
});

/* ===== CONNECTION FUNCTIONS ===== */

function connectToESP32() {
    const ip = document.getElementById('esp32-ip').value.trim();
    const port = document.getElementById('ws-port').value;

    if (!ip) {
        addLog('❌ Please enter ESP32 IP address', 'error');
        return;
    }

    if (!port || port < 1 || port > 65535) {
        addLog('❌ Invalid port number', 'error');
        return;
    }

    try {
        const wsUrl = `ws://${ip}:${port}/`;
        addLog(`🔗 Connecting to ${wsUrl}...`, 'info');

        ws = new WebSocket(wsUrl);
        ws.binaryType = 'arraybuffer';

        ws.onopen = () => {
            addLog('✅ Connected to ESP32!', 'success');
            updateConnectionStatus(true);
            document.getElementById('start-audio-btn').disabled = false;
        };

        ws.onmessage = (event) => {
            if (event.data instanceof ArrayBuffer) {
                handleAudioData(event.data);
            }
        };

        ws.onerror = (error) => {
            addLog(`❌ Connection error: ${error}`, 'error');
            updateConnectionStatus(false);
        };

        ws.onclose = () => {
            addLog('🔌 Disconnected from ESP32', 'warning');
            updateConnectionStatus(false);
            document.getElementById('start-audio-btn').disabled = true;
            document.getElementById('stop-audio-btn').disabled = true;
            stopAudio();
        };

    } catch (error) {
        addLog(`❌ Error: ${error.message}`, 'error');
    }
}

function disconnectFromESP32() {
    if (ws) {
        stopAudio();
        ws.close();
        ws = null;
        updateConnectionStatus(false);
        addLog('🔌 Manually disconnected', 'info');
    }
}

function updateConnectionStatus(connected) {
    const indicator = document.getElementById('status-indicator');
    const statusText = document.getElementById('status-text');
    const disconnectBtn = document.getElementById('disconnect-btn');
    const connectBtn = document.getElementById('connect-btn');

    if (connected) {
        indicator.classList.add('connected');
        indicator.textContent = '●';
        statusText.textContent = 'Connected';
        disconnectBtn.disabled = false;
        connectBtn.disabled = true;
    } else {
        indicator.classList.remove('connected');
        indicator.textContent = '●';
        statusText.textContent = 'Disconnected';
        disconnectBtn.disabled = true;
        connectBtn.disabled = false;
    }
}

/* ===== AUDIO FUNCTIONS ===== */

function startAudio() {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        addLog('❌ WebSocket not connected', 'error');
        return;
    }

    // Initialize AudioContext if needed
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)({
            sampleRate: 16000
        });
        addLog('🎵 AudioContext initialized at 16kHz', 'info');
    }

    // Resume AudioContext if suspended
    if (audioContext.state === 'suspended') {
        audioContext.resume().then(() => {
            addLog('🎵 AudioContext resumed', 'info');
        });
    }

    try {
        // Create nodes if not already created
        if (!gainNode) {
            gainNode = audioContext.createGain();
            gainNode.connect(audioContext.destination);
            gainNode.gain.value = parseFloat(document.getElementById('volume').value) / 100;
        }

        if (!analyser) {
            analyser = audioContext.createAnalyser();
            analyser.connect(gainNode);
            analyser.fftSize = 256;
        }

        isAudioPlaying = true;
        ws.send('start');
        document.getElementById('start-audio-btn').disabled = true;
        document.getElementById('stop-audio-btn').disabled = false;
        addLog('▶ Audio streaming started', 'success');

    } catch (error) {
        addLog(`❌ Error starting audio: ${error.message}`, 'error');
    }
}

function stopAudio() {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send('stop');
    }

    isAudioPlaying = false;
    document.getElementById('start-audio-btn').disabled = false;
    document.getElementById('stop-audio-btn').disabled = true;
    addLog('⏹ Audio streaming stopped', 'warning');

    // Clear canvas
    if (canvasCtx) {
        canvasCtx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

function handleAudioData(arrayBuffer) {
    if (!isAudioPlaying || !audioContext) return;

    try {
        // Convert ArrayBuffer to Int16Array
        const pcmData = new Int16Array(arrayBuffer);

        // Create AudioBuffer
        const audioBuffer = audioContext.createBuffer(
            1,
            pcmData.length,
            16000
        );

        // Copy PCM data to AudioBuffer
        const channelData = audioBuffer.getChannelData(0);
        for (let i = 0; i < pcmData.length; i++) {
            channelData[i] = pcmData[i] / 32768.0;
        }

        // Create BufferSource and play
        const source = audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(analyser);
        source.start(0);

        // Visualize audio
        visualizeAudio();

    } catch (error) {
        console.error('Error handling audio data:', error);
    }
}

function setVolume(value) {
    document.getElementById('volume-value').textContent = value + '%';

    if (gainNode) {
        gainNode.gain.value = value / 100;
    }
}

function visualizeAudio() {
    if (!analyser || !canvasCtx) return;

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(dataArray);

    // Clear canvas
    canvasCtx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw waveform
    canvasCtx.strokeStyle = '#00ff00';
    canvasCtx.lineWidth = 2;
    canvasCtx.beginPath();

    const sliceWidth = (canvas.width * 1.0) / dataArray.length;
    let x = 0;

    for (let i = 0; i < dataArray.length; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * canvas.height) / 2;

        if (i === 0) {
            canvasCtx.moveTo(x, y);
        } else {
            canvasCtx.lineTo(x, y);
        }

        x += sliceWidth;
    }

    canvasCtx.lineTo(canvas.width, canvas.height / 2);
    canvasCtx.stroke();

    // Continue animation if audio is playing
    if (isAudioPlaying) {
        requestAnimationFrame(visualizeAudio);
    }
}

/* ===== GPS FUNCTIONS ===== */

function updateGPSDisplay(lat, lng, sats, fix) {
    gpsData.lat = lat;
    gpsData.lng = lng;
    gpsData.sats = sats;
    gpsData.fix = fix;

    document.getElementById('gps-lat').textContent = lat.toFixed(6);
    document.getElementById('gps-lng').textContent = lng.toFixed(6);
    document.getElementById('gps-sats').textContent = sats;
    document.getElementById('gps-fix').textContent = fix ? 'YES ✓' : 'NO ✗';

    if (fix) {
        document.getElementById('open-map-btn').disabled = false;
    }
}

function openGoogleMaps() {
    if (!gpsData.fix) {
        addLog('❌ No GPS fix available', 'error');
        return;
    }

    const mapsUrl = `https://www.google.com/maps/search/${gpsData.lat},${gpsData.lng}`;
    window.open(mapsUrl, '_blank');
    addLog(`🗺 Opened Google Maps for ${gpsData.lat.toFixed(4)}, ${gpsData.lng.toFixed(4)}`, 'info');
}

/* ===== LOGGING FUNCTIONS ===== */

function addLog(message, type = 'info') {
    const logsContainer = document.getElementById('logs');
    const logEntry = document.createElement('div');
    logEntry.className = `log-entry ${type}`;

    const timestamp = new Date().toLocaleTimeString();
    logEntry.textContent = `[${timestamp}] ${message}`;

    logsContainer.appendChild(logEntry);
    logsContainer.scrollTop = logsContainer.scrollHeight;

    // Keep only last 100 logs
    while (logsContainer.children.length > 100) {
        logsContainer.removeChild(logsContainer.firstChild);
    }

    console.log(`[${type.toUpperCase()}]`, message);
}

function clearLogs() {
    document.getElementById('logs').innerHTML = '';
    addLog('Logs cleared', 'info');
}

/* ===== SETUP ESP32 COMMUNICATION (OPTIONAL) ===== */

// This function simulates receiving GPS data from ESP32
// You need to modify your ESP32 code to send GPS data via WebSocket
function initializeGPSUpdater() {
    // Set up interval to request GPS data (if you implement it in ESP32)
    setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
            // You can send a command to ESP32 to get GPS data
            // ws.send("get-gps");
        }
    }, 1000);
}

// Prevent accidental disconnects
window.addEventListener('beforeunload', (e) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
        stopAudio();
    }
});
