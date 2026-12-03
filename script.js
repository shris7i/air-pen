const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

const penColor = 'rgb(176, 225, 255)';

let strokes = [];
let currentStroke = null;
let smoothX = null;
let smoothY = null;
let openHandStartTime = null;
let lastClearTime = 0;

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
  currentStroke = null;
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

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(landmarks, tipIdx, pipIdx) {
  const wrist = landmarks[0];
  return dist(landmarks[tipIdx], wrist) > dist(landmarks[pipIdx], wrist) * 1.08;
}

// Check thumb extension by comparing thumb tip (4) vs IP joint (3) distance from pinky MCP (17)
// and index MCP (5) so it works across different hand angles
function isThumbExtended(landmarks) {
  const pinkyBase = landmarks[17];
  const indexBase = landmarks[5];
  const tipToPinky = dist(landmarks[4], pinkyBase);
  const ipToPinky = dist(landmarks[3], pinkyBase);
  const tipToIndex = dist(landmarks[4], indexBase);
  const ipToIndex = dist(landmarks[3], indexBase);

  return tipToPinky > ipToPinky * 1.08 && tipToIndex > ipToIndex * 1.08;
}

function getHandMode(landmarks) {
  const thumbUp = isThumbExtended(landmarks);
  const indexUp = isFingerExtended(landmarks, 8, 6);
  const middleUp = isFingerExtended(landmarks, 12, 10);
  const ringUp = isFingerExtended(landmarks, 16, 14);
  const pinkyUp = isFingerExtended(landmarks, 20, 18);

  const otherExtendedCount = [middleUp, ringUp, pinkyUp].filter(Boolean).length;

  // All 5 fingers spread open -> candidate for clear
  if (thumbUp && indexUp && middleUp && ringUp && pinkyUp) {
    return 'allFive';
  }

  // Index finger pointing alone -> draw
  if (indexUp && otherExtendedCount === 0) {
    return 'draw';
  }

  // Any other pose -> hover / pause
  return 'hover';
}

function drawStrokes() {
  ctx.save();
  ctx.shadowColor = penColor;
  ctx.shadowBlur = 15;
  ctx.strokeStyle = penColor;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    if (!stroke || stroke.length === 0) continue;
    ctx.beginPath();
    for (let i = 0; i < stroke.length; i++) {
      if (i === 0) ctx.moveTo(stroke[i].x, stroke[i].y);
      else ctx.lineTo(stroke[i].x, stroke[i].y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawCursor(isDrawing) {
  if (smoothX === null || smoothY === null) return;

  ctx.save();
  ctx.beginPath();
  ctx.arc(smoothX, smoothY, isDrawing ? 7 : 5, 0, Math.PI * 2);
  ctx.shadowColor = penColor;
  ctx.shadowBlur = 15;
  ctx.fillStyle = isDrawing ? '#FFFFFF' : penColor;
  ctx.fill();
  ctx.restore();
}

function onResults(results) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawStrokes();

  const handsList = results && results.multiHandLandmarks;
  if (!handsList || handsList.length === 0 || !handsList[0][8]) {
    currentStroke = null;
    smoothX = null;
    smoothY = null;
    openHandStartTime = null;
    return;
  }

  const landmarks = handsList[0];
  const rawMode = getHandMode(landmarks);
  const now = Date.now();

  let isDrawing = false;

  if (rawMode === 'allFive') {
    currentStroke = null;
    if (openHandStartTime === null) {
      openHandStartTime = now;
    } else if (now - openHandStartTime >= 250 && now - lastClearTime > 1500) {
      clearCanvas();
      lastClearTime = now;
      openHandStartTime = null;
    }
  } else {
    openHandStartTime = null;
    if (rawMode === 'draw') {
      isDrawing = true;
    } else {
      currentStroke = null;
    }
  }

  const tip = landmarks[8];
  const x = tip.x * canvas.width;
  const y = tip.y * canvas.height;

  if (smoothX === null || smoothY === null) {
    smoothX = x;
    smoothY = y;
  } else {
    const jumpDist = Math.hypot(x - smoothX, y - smoothY);
    const maxJump = Math.min(canvas.width, canvas.height) * 0.22;

    if (jumpDist > maxJump) {
      smoothX = x;
      smoothY = y;
      currentStroke = isDrawing ? [{ x: smoothX, y: smoothY }] : null;
      if (currentStroke) strokes.push(currentStroke);
      drawCursor(isDrawing);
      return;
    }

    smoothX += (x - smoothX) * 0.25;
    smoothY += (y - smoothY) * 0.25;
  }

  drawCursor(isDrawing);

  if (isDrawing) {
    if (!currentStroke) {
      currentStroke = [];
      strokes.push(currentStroke);
    }
    currentStroke.push({ x: smoothX, y: smoothY });
  }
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
