const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

const penColor = 'rgb(176, 225, 255)';

let strokes = [];
let currentStroke = [];
let drawing = false;
let smoothX = null;
let smoothY = null;

function resizeCanvas() {
  const oldWidth = canvas.width || window.innerWidth;
  const oldHeight = canvas.height || window.innerHeight;

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const scaleX = canvas.width / oldWidth;
  const scaleY = canvas.height / oldHeight;

  for (const stroke of strokes) {
    for (const point of stroke) {
      point.x *= scaleX;
      point.y *= scaleY;
    }
  }

  if (smoothX !== null) smoothX *= scaleX;
  if (smoothY !== null) smoothY *= scaleY;
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch (err) {
    console.error('Fullscreen failed:', err);
  }
}

function clearCanvas() {
  strokes = [];
  currentStroke = [];
  drawing = false;
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    clearCanvas();
  }

  if (e.key.toLowerCase() === 'f' && !e.repeat) {
    toggleFullscreen();
  }
});

// MediaPipe hand landmark indices:
// Index: tip=8, pip=6 | Middle: tip=12, pip=10 | Ring: tip=16, pip=14 | Pinky: tip=20, pip=18
function isFingerExtended(landmarks, tipIdx, pipIdx) {
  return landmarks[tipIdx].y < landmarks[pipIdx].y - 0.01;
}

function getGestureMode(landmarks) {
  const indexUp = isFingerExtended(landmarks, 8, 6);
  const middleUp = isFingerExtended(landmarks, 12, 10);
  const ringUp = isFingerExtended(landmarks, 16, 14);
  const pinkyUp = isFingerExtended(landmarks, 20, 18);

  const otherFingersUp = [middleUp, ringUp, pinkyUp].filter(Boolean).length;

  // Draw when index finger is raised and hand isn't wide open (2+ other fingers up)
  if (indexUp && otherFingersUp <= 1) {
    return 'draw';
  }

  // Open palm / 2+ other fingers raised or index lowered -> hover / lift pen
  return 'hover';
}

function drawStrokes() {
  ctx.shadowColor = penColor;
  ctx.shadowBlur = 15;
  ctx.strokeStyle = penColor;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    ctx.beginPath();
    for (let i = 0; i < stroke.length; i++) {
      if (i === 0) ctx.moveTo(stroke[i].x, stroke[i].y);
      else ctx.lineTo(stroke[i].x, stroke[i].y);
    }
    ctx.stroke();
  }
}

function drawCursor(isDrawingMode) {
  ctx.beginPath();
  ctx.arc(smoothX, smoothY, isDrawingMode ? 7 : 5, 0, Math.PI * 2);
  ctx.shadowColor = penColor;
  ctx.shadowBlur = 15;
  ctx.fillStyle = isDrawingMode ? '#FFFFFF' : penColor;
  ctx.fill();
}

function onResults(results) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawStrokes();

  if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
    drawing = false;
    smoothX = null;
    smoothY = null;
    ctx.shadowBlur = 0;
    return;
  }

  const landmarks = results.multiHandLandmarks[0];
  const mode = getGestureMode(landmarks);

  const tip = landmarks[8];
  const x = tip.x * canvas.width;
  const y = tip.y * canvas.height;

  if (smoothX === null) {
    smoothX = x;
    smoothY = y;
  } else {
    smoothX += (x - smoothX) * 0.25;
    smoothY += (y - smoothY) * 0.25;
  }

  const shouldDraw = mode === 'draw';
  drawCursor(shouldDraw);

  if (shouldDraw) {
    if (!drawing) {
      drawing = true;
      currentStroke = [];
      strokes.push(currentStroke);
    }
    currentStroke.push({ x: smoothX, y: smoothY });
  } else {
    drawing = false;
  }

  ctx.shadowBlur = 0;
}

const hands = new Hands({
  locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});

hands.setOptions({
  maxNumHands: 1,
  modelComplexity: 1,
  minDetectionConfidence: 0.6,
  minTrackingConfidence: 0.6
});

hands.onResults(onResults);

const camera = new Camera(video, {
  onFrame: async () => {
    await hands.send({ image: video });
  },
  width: 1280,
  height: 720
});

camera.start();
