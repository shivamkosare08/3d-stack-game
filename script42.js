window.focus();

let camera, scene, renderer;
let world;
let lastTime;
let stack = [];
let overhangs = [];
let particles = []; // Particle Array for Sparks
const boxHeight = 1;
const originalBoxSize = 3;
let autopilot;
let gameEnded;
let robotPrecision;

let scoreElement;
let instructionsElement;
let resultsElement;
let highScoreElement; // High Score Element reference

// High Score variable with localStorage
let highScore = localStorage.getItem('highScore') || 0;

// Web Audio API Synth
let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playPlaceSound() {
  initAudio();
  if (!audioCtx) return;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  const stackLen = stack ? stack.length : 1;
  const baseFreq = 220;
  const noteFreq = baseFreq * Math.pow(2, (stackLen % 24) / 12);

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(noteFreq, audioCtx.currentTime);

  gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start();
  osc.stop(audioCtx.currentTime + 0.2);
}

function playGameOverSound() {
  initAudio();
  if (!audioCtx) return;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(180, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.4);

  gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);

  osc.connect(gain);
  gain.connect(audioCtx.destination);

  osc.start();
  osc.stop(audioCtx.currentTime + 0.4);
}

// --- PARTICLE EFFECT SYSTEM ---
function spawnSparks(x, y, z, colorHex, count = 20) {
  const particleGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const particleMat = new THREE.MeshLambertMaterial({ 
    color: colorHex, 
    transparent: true, 
    opacity: 1 
  });

  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(particleGeo, particleMat.clone());
    mesh.position.set(x, y, z);

    const vx = (Math.random() - 0.5) * 0.15;
    const vy = Math.random() * 0.2 + 0.05; 
    const vz = (Math.random() - 0.5) * 0.15;

    scene.add(mesh);

    particles.push({
      mesh: mesh,
      velocity: new THREE.Vector3(vx, vy, vz),
      life: 1.0, 
      decay: 0.03 + Math.random() * 0.02
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.mesh.position.add(p.velocity);
    p.velocity.y -= 0.008; 
    
    p.life -= p.decay;
    p.mesh.material.opacity = p.life;

    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      particles.splice(i, 1);
    }
  }
}

function setRobotPrecision() {
  robotPrecision = (Math.random() - 0.5) * 0.8;
}

function init() {
  scoreElement = document.getElementById("score");
  instructionsElement = document.getElementById("instructions");
  resultsElement = document.getElementById("results");

  // High score element create ya fetch karna agar HTML mein maujood ho
  highScoreElement = document.getElementById("highScore");
  if (!highScoreElement) {
    // Agar HTML mein id="highScore" nahi hai, toh score ke neeche dynamically element create kar sakte hain
    highScoreElement = document.createElement("div");
    highScoreElement.id = "highScore";
    highScoreElement.style.position = "absolute";
    highScoreElement.style.top = "50px";
    highScoreElement.style.left = "50%";
    highScoreElement.style.transform = "translateX(-50%)";
    highScoreElement.style.color = "white";
    highScoreElement.style.fontFamily = "sans-serif";
    highScoreElement.style.fontSize = "18px";
    document.body.appendChild(highScoreElement);
  }
  highScoreElement.innerText = `High Score: ${highScore}`;

  autopilot = true;
  gameEnded = false;
  lastTime = 0;
  stack = [];
  overhangs = [];
  particles = [];
  setRobotPrecision();

  if (typeof CANNON === 'undefined' || typeof THREE === 'undefined') {
    console.error("Three.js ya Cannon.js load nahi ho paya.");
    return;
  }

  world = new CANNON.World();
  world.gravity.set(0, -10, 0);
  world.broadphase = new CANNON.NaiveBroadphase();
  world.solver.iterations = 40;

  const aspect = window.innerWidth / window.innerHeight;
  const width = 10;
  const height = width / aspect;

  camera = new THREE.OrthographicCamera(
    width / -2,
    width / 2,
    height / 2,
    height / -2,
    0,
    100
  );

  camera.position.set(4, 4, 4);
  camera.lookAt(0, 0, 0);

  scene = new THREE.Scene();

  addLayer(0, 0, originalBoxSize, originalBoxSize);
  addLayer(-10, 0, originalBoxSize, originalBoxSize, "x");

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.6);
  dirLight.position.set(10, 20, 0);
  scene.add(dirLight);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setAnimationLoop(animation);
  document.body.appendChild(renderer.domElement);
}

function startGame() {
  autopilot = false;
  gameEnded = false;
  lastTime = 0;

  if (instructionsElement) instructionsElement.style.display = "none";
  if (resultsElement) resultsElement.style.display = "none";
  if (scoreElement) scoreElement.innerText = 0;
  if (highScoreElement) highScoreElement.innerText = `High Score: ${highScore}`;

  if (world) {
    while (world.bodies.length > 0) {
      world.remove(world.bodies[0]);
    }
  }

  if (scene) {
    for (let i = scene.children.length - 1; i >= 0; i--) {
      const child = scene.children[i];
      if (child.type === "Mesh") {
        scene.remove(child);
      }
    }
  }

  stack = [];
  overhangs = [];
  particles = [];

  if (camera) {
    camera.position.set(4, 4, 4);
    camera.lookAt(0, 0, 0);
  }

  addLayer(0, 0, originalBoxSize, originalBoxSize);
  addLayer(-10, 0, originalBoxSize, originalBoxSize, "x");
}

function addLayer(x, z, width, depth, direction) {
  const y = boxHeight * stack.length;
  const layer = generateBox(x, y, z, width, depth, false);
  layer.direction = direction;
  stack.push(layer);
}

function addOverhang(x, z, width, depth) {
  const y = boxHeight * (stack.length - 1);
  const overhang = generateBox(x, y, z, width, depth, true);
  overhangs.push(overhang);
}

function generateBox(x, y, z, width, depth, falls) {
  const geometry = new THREE.BoxGeometry(width, boxHeight, depth);

  const stackLen = stack ? stack.length : 0;
  const hue = (stackLen * 20) % 360;
  const color = new THREE.Color(`hsl(${hue}, 85%, 55%)`);

  const material = new THREE.MeshLambertMaterial({ color });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  scene.add(mesh);

  const shape = new CANNON.Box(
    new CANNON.Vec3(width / 2, boxHeight / 2, depth / 2)
  );
  let mass = falls ? 5 : 0;
  mass *= width / originalBoxSize;
  mass *= depth / originalBoxSize;
  const body = new CANNON.Body({ mass, shape });
  body.position.set(x, y, z);
  world.addBody(body);

  return {
    threejs: mesh,
    cannonjs: body,
    width,
    depth
  };
}

function cutBox(topLayer, overlap, size, delta) {
  const direction = topLayer.direction;
  const newWidth = direction === "x" ? overlap : topLayer.width;
  const newDepth = direction === "z" ? overlap : topLayer.depth;

  topLayer.width = newWidth;
  topLayer.depth = newDepth;

  topLayer.threejs.scale[direction] = overlap / size;
  topLayer.threejs.position[direction] -= delta / 2;
  topLayer.cannonjs.position[direction] -= delta / 2;

  const shape = new CANNON.Box(
    new CANNON.Vec3(newWidth / 2, boxHeight / 2, newDepth / 2)
  );
  topLayer.cannonjs.shapes = [];
  topLayer.cannonjs.addShape(shape);
}

window.addEventListener("pointerdown", eventHandler);
window.addEventListener("keydown", function (event) {
  if (event.key === " ") {
    event.preventDefault();
    eventHandler();
    return;
  }
  if (event.key === "R" || event.key === "r") {
    event.preventDefault();
    startGame();
    return;
  }
});

function eventHandler() {
  initAudio();
  if (autopilot || gameEnded) {
    startGame();
  } else {
    splitBlockAndAddNextOneIfOverlaps();
  }
}

function splitBlockAndAddNextOneIfOverlaps() {
  if (gameEnded) return;

  const topLayer = stack[stack.length - 1];
  const previousLayer = stack[stack.length - 2];

  const direction = topLayer.direction;

  const size = direction === "x" ? topLayer.width : topLayer.depth;
  const delta =
    topLayer.threejs.position[direction] -
    previousLayer.threejs.position[direction];
  const overhangSize = Math.abs(delta);
  const overlap = size - overhangSize;

  if (overlap > 0) {
    cutBox(topLayer, overlap, size, delta);

    const overhangShift = (overlap / 2 + overhangSize / 2) * Math.sign(delta);
    const overhangX =
      direction === "x"
        ? topLayer.threejs.position.x + overhangShift
        : topLayer.threejs.position.x;
    const overhangZ =
      direction === "z"
        ? topLayer.threejs.position.z + overhangShift
        : topLayer.threejs.position.z;
    const overhangWidth = direction === "x" ? overhangSize : topLayer.width;
    const overhangDepth = direction === "z" ? overhangSize : topLayer.depth;

    addOverhang(overhangX, overhangZ, overhangWidth, overhangDepth);

    const currentColor = topLayer.threejs.material.color.getHex();
    spawnSparks(
      overhangX, 
      topLayer.threejs.position.y + boxHeight/2, 
      overhangZ, 
      overhangSize < 0.15 ? 0xffffff : currentColor, 
      overhangSize < 0.15 ? 30 : 15
    );

    const nextX = direction === "x" ? topLayer.threejs.position.x : -10;
    const nextZ = direction === "z" ? topLayer.threejs.position.z : -10;
    const newWidth = topLayer.width;
    const newDepth = topLayer.depth;
    const nextDirection = direction === "x" ? "z" : "x";

    const currentScore = stack.length - 1;
    if (scoreElement) scoreElement.innerText = currentScore;

    // High Score check & update logic
    if (currentScore > highScore) {
      highScore = currentScore;
      localStorage.setItem('highScore', highScore);
      if (highScoreElement) highScoreElement.innerText = `High Score: ${highScore}`;
    }

    addLayer(nextX, nextZ, newWidth, newDepth, nextDirection);

    playPlaceSound();
  } else {
    missedTheSpot();
  }
}

function missedTheSpot() {
  const topLayer = stack[stack.length - 1];

  addOverhang(
    topLayer.threejs.position.x,
    topLayer.threejs.position.z,
    topLayer.width,
    topLayer.depth
  );
  world.remove(topLayer.cannonjs);
  scene.remove(topLayer.threejs);

  gameEnded = true;
  if (resultsElement && !autopilot) resultsElement.style.display = "flex";

  playGameOverSound();
}

function animation(time) {
  if (lastTime) {
    const timePassed = time - lastTime;
    const speed = 0.008;

    const topLayer = stack[stack.length - 1];
    const previousLayer = stack[stack.length - 2];

    const boxShouldMove =
      !gameEnded &&
      (!autopilot ||
        (autopilot &&
          topLayer.threejs.position[topLayer.direction] <
          previousLayer.threejs.position[topLayer.direction] +
          robotPrecision));

    if (boxShouldMove) {
      topLayer.threejs.position[topLayer.direction] += speed * timePassed;
      topLayer.cannonjs.position[topLayer.direction] += speed * timePassed;

      if (topLayer.threejs.position[topLayer.direction] > 10) {
        missedTheSpot();
      }
    } else {
      if (autopilot) {
        splitBlockAndAddNextOneIfOverlaps();
        setRobotPrecision();
      }
    }

    if (camera.position.y < boxHeight * (stack.length - 2) + 4) {
      camera.position.y += speed * timePassed;
    }

    updatePhysics(timePassed);
    updateParticles(); 
    renderer.render(scene, camera);
  }
  lastTime = time;
}

function updatePhysics(timePassed) {
  world.step(Math.min(timePassed / 1000, 0.1));

  overhangs.forEach((element) => {
    element.threejs.position.copy(element.cannonjs.position);
    element.threejs.quaternion.copy(element.cannonjs.quaternion);
  });
}

window.addEventListener("resize", () => {
  if (!camera || !renderer) return;

  const aspect = window.innerWidth / window.innerHeight;
  const width = 10;
  const height = width / aspect;

  camera.top = height / 2;
  camera.bottom = height / -2;

  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.render(scene, camera);
});

window.addEventListener("DOMContentLoaded", init);
