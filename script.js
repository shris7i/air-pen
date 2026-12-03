const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

const penColor = 'rgb(176, 225, 255)';

let strokes = [];
let currentStroke = null;
let shiftHeld = false;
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

window.addEventListener('keydown', (e) => {
  if (e.key === 'Shift') {
    if (!shiftHeld) {
      shiftHeld = true;
      currentStroke = [];
      strokes.push(currentStroke);
    }
  }

  if (e.code === 'Space') {
    e.preventDefault();
    strokes = [];
    currentStroke = null;
  }

  if (e.key.toLowerCase() === 'f' && !e.repeat) {
    toggleFullscreen();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') {
    shiftHeld = false;
    currentStroke = null;
  }
});

window.addEventListener('blur', () => {
  shiftHeld = false;
  currentStroke = null;
});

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

function drawCursor() {
  if (smoothX === null || smoothY === null) return;

  ctx.save();
  ctx.beginPath();
  ctx.arc(smoothX, smoothY, 6, 0, Math.PI * 2);
  ctx.shadowColor = penColor;
  ctx.shadowBlur = 15;
  ctx.fillStyle = shiftHeld ? '#FFFFFF' : penColor;
  ctx.fill();
  ctx.restore();
}

function onResults(results) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawStrokes();

  const handsList = results && results.multiHandLandmarks;
  if (!handsList || handsList.length === 0 || !handsList[0][8]) {
    smoothX = null;
    smoothY = null;
    return;
  }

  const tip = handsList[0][8];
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
      if (shiftHeld) {
        currentStroke = [{ x: smoothX, y: smoothY }];
        strokes.push(currentStroke);
      }
      return;
    }

    smoothX += (x - smoothX) * 0.25;
    smoothY += (y - smoothY) * 0.25;
  }

  drawCursor();

  if (shiftHeld) {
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
  minDetectionConfidence: 0.5,
  minTrackingConfidence: 0.5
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
