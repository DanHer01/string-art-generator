"use strict";

// Global variables for canvas and image processing
let canvas, ctx;
let processedImageData = null;
let errorArray = [];
let pinCoords = [];
let lineCache = {}; // Caches precomputed line points: key "i_j" → array of points
let steps = [];

let pinShape = "circle"; // "circle" or "square"

// Parameters with defaults
let numPins = 300;
let numChords = 4000;
let lineWeight = 20; // Default line weight is now 20
let imgSize = 500;   // Working square size for processing

let darkMode = false; // Global flag for dark mode (false by default)

let cropper = null;
let croppedImage = null;

// For progress display
let progressBar;

document.addEventListener("DOMContentLoaded", () => {
  canvas = document.getElementById("art-canvas");
  ctx = canvas.getContext("2d");
  // Enable antialiasing (image smoothing)
  ctx.imageSmoothingEnabled = true;
  progressBar = document.getElementById("progressBar");

  // Set up event listeners
  document.getElementById("imageUpload").addEventListener("change", handleImageUpload);
  document.getElementById("generateBtn").addEventListener("click", () => {
    numPins = parseInt(document.getElementById("numPins").value) || 300;
    numChords = parseInt(document.getElementById("numChords").value) || 4000;
    lineWeight = parseInt(document.getElementById("lineWeight").value) || 20;
    if (!croppedImage) {
      alert("Please upload and crop an image first.");
      return;
    }
    // Show progress section when generation starts
    document.getElementById("progressSection").style.display = "block";
    updateProgress(0);
    generateStringArt();
  });
  document.getElementById("downloadStepsBtn").addEventListener("click", downloadSteps);
  document.getElementById("downloadSVGBtn").addEventListener("click", downloadSVG);
  document.getElementById("toggleDarkMode").addEventListener("change", toggleDarkMode);

  // When the crop modal is shown, initialize Cropper at the right time.
  document.getElementById("cropModal").addEventListener("shown.bs.modal", () => {
    const cropImage = document.getElementById("cropImage");
    if (cropper) {
      cropper.destroy();
    }
    cropper = new Cropper(cropImage, {
      aspectRatio: 1,
      viewMode: 1,
      autoCropArea: 1
    });
  });
  // Update cropper on window resize
  window.addEventListener("resize", () => {
    if (cropper) {
      cropper.update();
    }
    resizeCanvas();
  });

  resizeCanvas();
});

const circleBtn = document.getElementById("circlePinsBtn");
const squareBtn = document.getElementById("squarePinsBtn");
const hexagonBtn = document.getElementById("hexagonPinsBtn");

function selectPinShape(shape) {
  pinShape = shape;
  const btns = [
    { btn: circleBtn, shape: "circle" },
    { btn: squareBtn, shape: "square" },
    { btn: hexagonBtn, shape: "hexagon" }
  ];
  btns.forEach(({ btn, shape: s }) => {
    const selected = (s === shape);
    btn.classList.toggle("selected", selected);
    btn.setAttribute("aria-checked", selected ? "true" : "false");
    btn.querySelector(".checkmark").style.visibility = selected ? "visible" : "hidden";
  });
  calculatePinCoords();
  renderPins();
}

circleBtn.addEventListener("click", () => selectPinShape("circle"));
squareBtn.addEventListener("click", () => selectPinShape("square"));
hexagonBtn.addEventListener("click", () => selectPinShape("hexagon"));

// Resize the canvas so that it fills the available viewport (minus the 400px control pane) while remaining square (min 480px)
function resizeCanvas() {
  const rightPaneWidth = 400;
  const availableWidth = window.innerWidth - rightPaneWidth;
  const availableHeight = window.innerHeight;
  const size = Math.max(480, Math.min(availableWidth, availableHeight));
  canvas.width = size;
  canvas.height = size;
  // Also update the canvas container's background in dark mode
  document.getElementById("canvas-wrapper").style.backgroundColor = darkMode ? "#333" : "#fff";
}

// Update progress bar display
function updateProgress(percent) {
  percent = Math.min(100, Math.max(0, percent));
  progressBar.style.width = percent + "%";
  progressBar.textContent = Math.floor(percent) + "%";
}

// --- Dark Mode Toggle ---
function toggleDarkMode(event) {
    darkMode = event.target.checked;
    const newBgColor = darkMode ? "#333" : "#fff";
    // Immediately update the canvas and container background colors.
    canvas.style.backgroundColor = newBgColor;
    document.getElementById("canvas-wrapper").style.backgroundColor = newBgColor;
    
    // Clear the canvas immediately with the new background color.
    ctx.fillStyle = newBgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  
    // If an image has been cropped, re-generate string art in the new mode.
    if (croppedImage) {
      document.getElementById("progressSection").style.display = "block";
      updateProgress(0);
      generateStringArt();
    }
  }
  

// --- Image Upload and Cropping ---
function handleImageUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    showCropModal(e.target.result);
  };
  reader.onerror = (err) => {
    console.error("Error reading file", err);
    alert("Error reading file");
  };
  reader.readAsDataURL(file);
}

function showCropModal(imageUrl) {
  const cropImage = document.getElementById("cropImage");
  cropImage.src = imageUrl;
  // The crop image is styled via CSS to fill the modal.
  const cropModal = new bootstrap.Modal(document.getElementById("cropModal"), {
    backdrop: 'static',
    keyboard: false
  });
  cropModal.show();
  // (Cropper will be initialized in the "shown.bs.modal" handler above.)
}

document.getElementById("cropConfirmBtn").addEventListener("click", () => {
  try {
    // Get the cropped canvas from Cropper
    const croppedCanvas = cropper.getCroppedCanvas({
      width: imgSize,
      height: imgSize
    });
    // Convert to grayscale by processing pixel data
    const ctx2 = croppedCanvas.getContext("2d");
    const imageData = ctx2.getImageData(0, 0, croppedCanvas.width, croppedCanvas.height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i+1], b = data[i+2];
      const gray = 0.3 * r + 0.59 * g + 0.11 * b;
      data[i] = data[i+1] = data[i+2] = gray;
    }
    ctx2.putImageData(imageData, 0, 0);
    // Create a new image from the grayscale data
    croppedImage = new Image();
    croppedImage.src = croppedCanvas.toDataURL("image/jpeg");
    croppedImage.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(croppedImage, 0, 0, canvas.width, canvas.height);
    };
  } catch (err) {
    console.error("Error during cropping", err);
    alert("Error during cropping");
  }
});

// --- String Art Generation ---
function generateStringArt() {
  try {
    // Reset arrays and caches
    steps = [];
    errorArray = [];
    pinCoords = [];
    lineCache = {};
    
    const offCanvas = document.createElement("canvas");
    offCanvas.width = imgSize;
    offCanvas.height = imgSize;
    const offCtx = offCanvas.getContext("2d");
    offCtx.drawImage(croppedImage, 0, 0, imgSize, imgSize);
    processedImageData = offCtx.getImageData(0, 0, imgSize, imgSize);

    // Build error array:
    // Light mode: error = 255 - brightness (target dark areas)
    // Dark mode: error = brightness (target bright areas)
    for (let i = 0; i < processedImageData.data.length; i += 4) {
      const brightness = processedImageData.data[i];
      errorArray.push(darkMode ? brightness : 255 - brightness);
    }

    calculatePinCoords();
    precalculateAllPotentialLines();
    calculateLinesChunked();
  } catch (err) {
    console.error("Error in generateStringArt:", err);
    alert("An error occurred during string art generation.");
  }
}

function calculatePinCoords() {
  pinCoords = [];
  if (pinShape === "circle") {
    const center = imgSize / 2;
    const radius = center - 1;
    for (let i = 0; i < numPins; i++) {
      const angle = (2 * Math.PI * i) / numPins;
      const x = Math.floor(center + radius * Math.cos(angle));
      const y = Math.floor(center + radius * Math.sin(angle));
      pinCoords.push({ x, y });
    }
  } else if (pinShape === "square") {
    const sidePins = Math.floor(numPins / 4);
    const remainder = numPins % 4;
    const size = imgSize - 2;
    let count = 0;
    // Top edge
    for (let i = 0; i < sidePins + (remainder > 0 ? 1 : 0); i++, count++) {
      pinCoords.push({ x: Math.floor(i * size / (sidePins + (remainder > 0 ? 1 : 0) - 1)), y: 0 });
    }
    // Right edge
    for (let i = 1; i < sidePins + (remainder > 1 ? 1 : 0); i++, count++) {
      pinCoords.push({ x: size, y: Math.floor(i * size / (sidePins + (remainder > 1 ? 1 : 0) - 1)) });
    }
    // Bottom edge
    for (let i = 1; i < sidePins + (remainder > 2 ? 1 : 0); i++, count++) {
      pinCoords.push({ x: size - Math.floor(i * size / (sidePins + (remainder > 2 ? 1 : 0) - 1)), y: size });
    }
    // Left edge
    for (let i = 1; count < numPins; i++, count++) {
      pinCoords.push({ x: 0, y: size - Math.floor(i * size / (sidePins - 1)) });
    }
  } else if (pinShape === "hexagon") {
    const center = imgSize / 2;
    const radius = center - 1;
    // Calculate the length of one hexagon side
    const sideLength = 2 * radius * Math.sin(Math.PI / 6);
    // Total perimeter
    const perimeter = 6 * sideLength;
    // Distance between pins along the perimeter
    const step = perimeter / numPins;
    let coords = [];
    for (let i = 0; i < 6; i++) {
      const angle1 = Math.PI / 3 * i;
      const angle2 = Math.PI / 3 * (i + 1);
      const x1 = center + radius * Math.cos(angle1);
      const y1 = center + radius * Math.sin(angle1);
      const x2 = center + radius * Math.cos(angle2);
      const y2 = center + radius * Math.sin(angle2);
      coords.push({ x1, y1, x2, y2 });
    }
    let pinsPlaced = 0;
    for (let side = 0; side < 6; side++) {
      const { x1, y1, x2, y2 } = coords[side];
      // Number of pins for this side
      const pinsOnSide = Math.round(numPins * (Math.hypot(x2 - x1, y2 - y1) / perimeter));
      for (let j = 0; j < pinsOnSide && pinsPlaced < numPins; j++, pinsPlaced++) {
        const t = j / pinsOnSide;
        const x = Math.floor(x1 + t * (x2 - x1));
        const y = Math.floor(y1 + t * (y2 - y1));
        pinCoords.push({ x, y });
      }
    }
    // If rounding caused fewer pins, fill the rest at the corners
    while (pinCoords.length < numPins) {
      const angle = (2 * Math.PI * pinCoords.length) / numPins;
      const x = Math.floor(center + radius * Math.cos(angle));
      const y = Math.floor(center + radius * Math.sin(angle));
      pinCoords.push({ x, y });
    }
  }
}

// Update selectPinShape to recalculate and render pins
function selectPinShape(shape) {
  if (shapeLocked) return;
  pinShape = shape;
  const btns = [
    { btn: circleBtn, shape: "circle" },
    { btn: squareBtn, shape: "square" },
    { btn: hexagonBtn, shape: "hexagon" }
  ];
  btns.forEach(({ btn, shape: s }) => {
    const selected = (s === shape);
    btn.classList.toggle("selected", selected);
    btn.setAttribute("aria-checked", selected ? "true" : "false");
    btn.querySelector(".checkmark").style.visibility = selected ? "visible" : "hidden";
  });
  calculatePinCoords();
  renderPins();
}

document.getElementById("numPins").addEventListener("input", (e) => {
  numPins = parseInt(e.target.value) || 10;
  calculatePinCoords();
  renderPins();
});

function renderPins() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = darkMode ? "#333" : "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const scale = canvas.width / imgSize;
  ctx.fillStyle = "#000"; // Black color for pins
  for (const pin of pinCoords) {
    ctx.beginPath();
    ctx.arc(pin.x * scale, pin.y * scale, 2, 0, 2 * Math.PI); // 2px radius
    ctx.fill();
  }
}

function precalculateAllPotentialLines() {
  for (let i = 0; i < numPins; i++) {
    for (let j = i + 1; j < numPins; j++) {
      const dx = pinCoords[j].x - pinCoords[i].x;
      const dy = pinCoords[j].y - pinCoords[i].y;
      const dist = Math.floor(Math.sqrt(dx * dx + dy * dy));
      if (dist < 10) continue;
      const pts = linspacePoints(pinCoords[i], pinCoords[j], dist);
      lineCache[`${i}_${j}`] = pts;
      lineCache[`${j}_${i}`] = pts;
    }
  }
}

function linspacePoints(p0, p1, numPoints) {
  const points = [];
  for (let k = 0; k < numPoints; k++) {
    const t = k / (numPoints - 1);
    const x = Math.floor(p0.x + t * (p1.x - p0.x));
    const y = Math.floor(p0.y + t * (p1.y - p0.y));
    points.push({ x, y });
  }
  return points;
}

// Process chord generation in chunks so the UI remains responsive.
function calculateLinesChunked() {
  let currentPin = 0;
  const lastPins = [];
  const maxHistory = 20;
  let chord = 0;
  const chunkSize = 50;

  function processChunk() {
    const end = Math.min(chord + chunkSize, numChords);
    for (; chord < end; chord++) {
      let bestPin = -1;
      let maxLineError = -1;
      let bestKey = null;
      for (let offset = 1; offset < numPins; offset++) {
        const testPin = (currentPin + offset) % numPins;
        if (lastPins.includes(testPin)) continue;
        const key = currentPin < testPin ? `${currentPin}_${testPin}` : `${testPin}_${currentPin}`;
        const pts = lineCache[key];
        if (!pts) continue;
        let sumError = 0;
        for (const pt of pts) {
          const idx = pt.y * imgSize + pt.x;
          sumError += errorArray[idx];
        }
        if (sumError > maxLineError) {
          maxLineError = sumError;
          bestPin = testPin;
          bestKey = key;
        }
      }
      if (bestPin === -1) break;
      steps.push({ from: currentPin, to: bestPin });
      const pts = lineCache[bestKey];
      for (const pt of pts) {
        const idx = pt.y * imgSize + pt.x;
        errorArray[idx] = Math.max(errorArray[idx] - lineWeight, 0);
      }
      lastPins.push(bestPin);
      if (lastPins.length > maxHistory) lastPins.shift();
      currentPin = bestPin;
    }
    updateProgress((chord / numChords) * 100);
    if (chord < numChords) {
      setTimeout(processChunk, 1);
    } else {
      updateProgress(100);
      renderStringArt();
      showSuccessMessage();
    }
  }
  processChunk();
}

let shapeLocked = false; // Add this global flag

function renderStringArt(animated = true) {
  shapeLocked = true; // Lock shape selection while drawing

  // Fill background based on mode
  ctx.fillStyle = darkMode ? "#333" : "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Draw pins as black 2px dots
  const scale = canvas.width / imgSize;
  ctx.save();
  ctx.fillStyle = "#000";
  for (const pin of pinCoords) {
    ctx.beginPath();
    ctx.arc(pin.x * scale, pin.y * scale, 2, 0, 2 * Math.PI); // 2px radius
    ctx.fill();
  }
  ctx.restore();

  // Draw lines between pins according to steps
  ctx.save();
  ctx.strokeStyle = darkMode ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.12)";
  ctx.lineWidth = 0.5;
  ctx.globalAlpha = 1;
  if (!animated) {
    for (let i = 1; i < steps.length; i++) {
      const nail1 = pinCoords[steps[i - 1].to];
      const nail2 = pinCoords[steps[i].to];
      ctx.beginPath();
      ctx.moveTo(nail1.x * scale, nail1.y * scale);
      ctx.lineTo(nail2.x * scale, nail2.y * scale);
      ctx.stroke();
    }
    ctx.restore();
    shapeLocked = false; // Unlock after drawing
    showCompleteMessage();
    return;
  }

  // Animated: draw lines one by one
  let i = 1;
  function drawNextLine() {
    if (i >= steps.length) {
      ctx.restore();
      shapeLocked = false; // Unlock after animation completes
      showCompleteMessage();
      return;
    }
    const nail1 = pinCoords[steps[i - 1].to];
    const nail2 = pinCoords[steps[i].to];
    ctx.beginPath();
    ctx.moveTo(nail1.x * scale, nail1.y * scale);
    ctx.lineTo(nail2.x * scale, nail2.y * scale);
    ctx.stroke();
    i++;
    requestAnimationFrame(drawNextLine);
  }
  drawNextLine();
}

// Show a complete message when rendering is done
function showCompleteMessage() {
  const progressSection = document.getElementById("progressSection");
  const progressMessage = document.getElementById("progressMessage");
  progressSection.querySelector(".progress").style.display = "none";
  progressMessage.style.display = "block";
  progressMessage.style.opacity = 1;
  progressMessage.textContent = "String art rendering complete!";
  setTimeout(() => {
    progressMessage.style.transition = "opacity 1s";
    progressMessage.style.opacity = 0;
    setTimeout(() => {
      progressMessage.style.display = "none";
      progressSection.style.display = "none";
      progressSection.querySelector(".progress").style.display = "block";
      updateProgress(0);
    }, 1000);
  }, 2000);
}

function showSuccessMessage() {
  const progressSection = document.getElementById("progressSection");
  const progressMessage = document.getElementById("progressMessage");
  progressSection.querySelector(".progress").style.display = "none";
  progressMessage.style.display = "block";
  progressMessage.style.opacity = 1;
  progressMessage.textContent = "Generation complete!";
  setTimeout(() => {
    progressMessage.style.transition = "opacity 1s";
    progressMessage.style.opacity = 0;
    setTimeout(() => {
      progressMessage.style.display = "none";
      progressSection.style.display = "none";
      progressSection.querySelector(".progress").style.display = "block";
      updateProgress(0);
    }, 1000);
  }, 2000);
}

// --- Download Options ---
function downloadSteps() {
  if (steps.length === 0) {
    alert("No steps generated. Please generate the string art first.");
    return;
  }
  let content = "String Art Steps:\n";
  steps.forEach((step, idx) => {
    content += `${idx + 1}: From Pin ${step.from} to Pin ${step.to}\n`;
  });
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "string_art_steps.txt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadSVG() {
    if (steps.length === 0) {
      alert("No steps generated. Please generate the string art first.");
      return;
    }
    let bgColor = darkMode ? "#333" : "#fff";
    let strokeColor = darkMode ? "rgba(255, 255, 255, 0.5)" : "#000";
    let svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${imgSize} ${imgSize}" width="${imgSize}" height="${imgSize}">`;
    svgContent += `<rect width="100%" height="100%" fill="${bgColor}"/>`;
    for (const step of steps) {
      const pFrom = pinCoords[step.from];
      const pTo = pinCoords[step.to];
      svgContent += `<line x1="${pFrom.x}" y1="${pFrom.y}" x2="${pTo.x}" y2="${pTo.y}" stroke="${strokeColor}" stroke-width="0.5" />`;
    }
    svgContent += `</svg>`;
    const blob = new Blob([svgContent], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "string_art.svg";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }