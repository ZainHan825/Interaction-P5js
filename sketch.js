let video;
let prevFrame;
let shadowLayer;

let bodyPose;
let handPose;
let poses = [];
let hands = [];

let ribbons = {};
let cherishEffects = [];
let ambientDust = [];

let arabicBlessings = [
  'سلام', 'نور', 'لقاء', 'أمل', 'فرح', 
  'أمان', 'ود', 'حياة', 'ذكرى', 'روح'
];
let wordIndex = 0;
let wordPointCache = {};

let handTouchCooldown = 0;

// 擁抱與磁力圓形軌道狀態管理
let hugState = {
  active: false,
  x: 400,
  y: 300,
  radius: 135,
  orbitAngle: 0,
  activeCherish: null,
  holdTimer: 0,
  lostFrames: 0,
  modeLabel: ''
};

const RIBBON_LIMBS = [
  ['left_wrist', 'leftWrist'],
  ['right_wrist', 'rightWrist']
];
const RIBBON_SPACING = 64;
const RIBBON_MAX_WORDS = 7;

const BG_H = 40;
const BG_S = 6;
const BG_B = 95;

const BROWN = [97, 60, 34];
const INDIGO = [58, 124, 240];
const ROSE = [245, 54, 98];
const RED = [242, 29, 47];
const GOLD = [225, 182, 75];
const SILVER = [185, 195, 210];

// =========================================================================
// Tone.js 溫潤深邃、悶感神秘低頻空間聲響引擎
// =========================================================================
let toneReady = false;
let toneInitializing = false;
let oudSynth = null;
let padSynth = null;
let chimeSynth = null;
let lastNoteTime = 0;
let lastArpTime = 0;
let arpStep = 0;

// 基礎希賈茲（Hijaz）中東神秘音階（偏中低音域，完全無尖銳高音）
let smoothHijazScale = [
  "D3", "Eb3", "F#3", "G3", "A3", "Bb3", "C4",
  "D4", "Eb4", "F#4", "G4", "A4"
];

// 擁抱時的神秘流動琶音（降八度 + 保留 Eb 與 Bb 的神秘和聲張力）
let mysticHugArpNotes = [
  "D4", "F#4", "G4", "A4", "Bb4", "D5", "Eb5", "D5", "Bb4", "A4", "G4", "F#4"
];

function setup() {
  createCanvas(800, 600);
  pixelDensity(1);
  colorMode(HSB, 360, 100, 100, 100);
  textAlign(CENTER, CENTER);

  video = createCapture(VIDEO);
  video.size(800, 600);
  video.hide();

  prevFrame = createImage(100, 75);
  
  shadowLayer = createGraphics(width, height);
  shadowLayer.colorMode(HSB, 360, 100, 100, 100);
  shadowLayer.noStroke();

  for (let i = 0; i < 85; i++) {
    ambientDust.push({
      x: random(width),
      y: random(height),
      size: random(0.9, 1.5),
      alpha: random(10, 24),
      speedY: random(-0.18, -0.04),
      phase: random(TWO_PI)
    });
  }

  initAIModels();
}

function initAIModels() {
  if (typeof ml5 === 'undefined') {
    console.warn("ml5 尚未載入");
    return;
  }

  ml5.bodyPose("MoveNet", { flipped: true }, (loadedBodyPose) => {
    bodyPose = loadedBodyPose;
    bodyPose.detectStart(video, (results) => {
      poses = results;
    });
  });

  ml5.handPose({ maxHands: 4, flipped: true }, (loadedHandPose) => {
    handPose = loadedHandPose;
    handPose.detectStart(video, (results) => {
      hands = results;
    });
  });
}

function getPoseKeypoint(pose, snakeName, camelName) {
  if (!pose || !pose.keypoints) return null;
  let kp = pose.keypoints.find(k => k.name === snakeName || k.name === camelName);
  if (kp) return kp;
  if (pose[camelName]) return pose[camelName];
  return null;
}

function draw() {
  background(BG_H, BG_S, BG_B); 
  if (handTouchCooldown > 0) handTouchCooldown--;

  updateShadowLayer();
  image(shadowLayer, 0, 0);

  drawAmbientDust();

  // 1. 追蹤手腕生成細沙祝福語絲帶
  let limbHeads = [];
  let activeKeys = new Set();

  poses.forEach((pose, personIdx) => {
    for (let [sName, cName] of RIBBON_LIMBS) {
      let kp = getPoseKeypoint(pose, sName, cName);
      let keyId = `p${personIdx}_${sName}`;
      if (kp && (kp.confidence === undefined || kp.confidence > 0.25)) {
        activeKeys.add(keyId);
        limbHeads.push({ id: keyId, x: kp.x, y: kp.y });
        updateRibbonHead(keyId, kp.x, kp.y);
      }
    }
  });

  for (let rid in ribbons) {
    ribbons[rid].tracking = activeKeys.has(rid);
  }

  // 2. 單人雙臂環抱自己 / 雙人擁抱偵測與磁力圓環控制
  updateHugAndCircleRiver();

  // 3. 非擁抱狀態下：單人合十 / 雙人握手 -> 深靛藍「تقدير」
  if (!hugState.active) {
    checkPalmTouchOrHandshake();
  }

  // 4. 非擁抱狀態下：手腕掃過別人字串打散成紅沙
  if (!hugState.active && handTouchCooldown < 40 && limbHeads.length > 0) {
    let hit = false;
    for (let rid in ribbons) {
      let r = ribbons[rid];
      for (let k = 2; k < r.slots.length; k++) {
        let w = r.slots[k];
        if (!w || w.age < 25 || w.magnetized) continue;
        for (let h of limbHeads) {
          if (h.id === rid) continue;
          if (dist(h.x, h.y, w.x, w.y) < 42) {
            r.scatterSlot(k, h);
            hit = true;
            break;
          }
        }
      }
    }
    if (hit) playFlowingNote(height * 0.35, true);
  }

  // 5. 若正在擁抱：所有文字受磁力吸引排成圓形軌道並旋轉（無底部圓形暗影）
  if (hugState.active) {
    applyMagneticCircleRiver();
    drawSubtleCircleSparkles();
  }

  // 6. 更新並繪製所有祝福語文字
  for (let rid in ribbons) {
    let r = ribbons[rid];
    r.update();
    r.display();
    if (!r.tracking && r.isEmpty()) {
      delete ribbons[rid];
    }
  }

  // 7. 更新並繪製中心大字「تقدير」
  for (let i = cherishEffects.length - 1; i >= 0; i--) {
    cherishEffects[i].update();
    cherishEffects[i].display();
    if (cherishEffects[i].isDead()) {
      cherishEffects.splice(i, 1);
    }
  }

  drawStatus();
}

function drawStatus() {
  let ml5Status = (typeof ml5 !== 'undefined') ? 'loaded' : 'MISSING';
  let bodyStatus = bodyPose ? 'ready' : 'loading';
  let soundStatus = toneReady ? 'ON' : (typeof Tone === 'undefined' ? 'Tone MISSING' : 'CLICK SCREEN FOR SOUND');
  let hugStatus = hugState.active ? ` | HUG LOCKED (${hugState.modeLabel})` : '';

  noStroke();
  fill(25, 55, 35, 85);
  textSize(11);
  textAlign(LEFT, BOTTOM);
  text(`ml5: ${ml5Status} | body: ${bodyStatus} | people: ${poses.length} | sound: ${soundStatus}${hugStatus}`, 10, height - 8);
  textAlign(CENTER, CENTER);
}

function drawAmbientDust() {
  noStroke();
  for (let d of ambientDust) {
    d.y += d.speedY;
    d.x += (noise(d.y * 0.01, frameCount * 0.003 + d.phase) - 0.5) * 0.6;
    if (d.y < 0) {
      d.y = height;
      d.x = random(width);
    }
    let twinkle = d.alpha * (0.65 + 0.35 * sin(frameCount * 0.05 + d.phase));
    fill(25, 55, 45, twinkle);
    rect(d.x, d.y, d.size, d.size);
  }
}

function beginSand(rgb) {
  drawingContext.save();
  drawingContext.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

function sandDot(x, y, size, alpha) {
  drawingContext.globalAlpha = constrain(alpha / 100, 0, 1);
  drawingContext.fillRect(x, y, size, size);
}

function endSand() {
  drawingContext.restore();
}

function sampleArabicWordToFineSand(word, fontFamily, fontSize, isBold, densityStep) {
  let pg = createGraphics(500, 220);
  pg.pixelDensity(1);
  pg.clear();
  pg.fill(255);
  pg.noStroke();
  pg.textAlign(CENTER, CENTER);
  pg.textFont(fontFamily);
  if (isBold) pg.textStyle(BOLD);
  pg.textSize(fontSize);
  pg.text(word, pg.width / 2, pg.height / 2);
  pg.loadPixels();

  let particles = [];
  for (let py = 0; py < pg.height; py += densityStep) {
    for (let px = 0; px < pg.width; px += densityStep) {
      let idx = (px + py * pg.width) * 4;
      if (pg.pixels[idx + 3] > 90) {
        particles.push({
          lx: px - pg.width / 2 + random(-0.3, 0.3),
          ly: py - pg.height / 2 + random(-0.3, 0.3)
        });
      }
    }
  }
  pg.remove();
  return particles;
}

function getWordPoints(word, fontSize) {
  let cacheKey = word + '_' + round(fontSize);
  if (!wordPointCache[cacheKey]) {
    wordPointCache[cacheKey] = sampleArabicWordToFineSand(word, 'Aref Ruqaa, Amiri, serif', fontSize, false, 1);
  }
  return wordPointCache[cacheKey];
}

function nextBlessing() {
  let w = arabicBlessings[wordIndex % arabicBlessings.length];
  wordIndex++;
  return w;
}

function updateRibbonHead(ribbonId, rawX, rawY) {
  if (!ribbons[ribbonId]) {
    ribbons[ribbonId] = new WordRibbon(ribbonId, rawX, rawY);
  } else {
    ribbons[ribbonId].moveHead(rawX, rawY);
  }
}

function checkPalmTouchOrHandshake() {
  if (handTouchCooldown > 0) return;

  if (hands.length >= 2) {
    let handPoints = [];
    for (let h of hands) {
      if (h.keypoints && h.keypoints.length > 0) {
        let p0 = h.keypoints[0];
        let p9 = h.keypoints[9] || h.keypoints[Math.floor(h.keypoints.length / 2)];
        handPoints.push({
          x: (p0.x + p9.x) * 0.5,
          y: (p0.y + p9.y) * 0.5
        });
      }
    }

    for (let i = 0; i < handPoints.length; i++) {
      for (let j = i + 1; j < handPoints.length; j++) {
        let d = dist(handPoints[i].x, handPoints[i].y, handPoints[j].x, handPoints[j].y);
        if (d < 110) {
          let cx = (handPoints[i].x + handPoints[j].x) * 0.5;
          let cy = (handPoints[i].y + handPoints[j].y) * 0.5;
          cherishEffects.push(new FineSandCherishEffect(cx, cy, 'indigo', false));
          handTouchCooldown = 95;
          playCherishChord();
          return;
        }
      }
    }
  }
}

function detectHugGesture() {
  // 1. 雙人擁抱偵測
  if (poses.length >= 2) {
    let peopleCenters = [];
    for (let pose of poses) {
      let ls = getPoseKeypoint(pose, 'left_shoulder', 'leftShoulder');
      let rs = getPoseKeypoint(pose, 'right_shoulder', 'rightShoulder');
      if (ls && rs && (ls.confidence === undefined || (ls.confidence > 0.18 && rs.confidence > 0.18))) {
        let shoulderWidth = dist(ls.x, ls.y, rs.x, rs.y);
        peopleCenters.push({
          x: (ls.x + rs.x) * 0.5,
          y: (ls.y + rs.y) * 0.5,
          width: shoulderWidth
        });
      }
    }

    for (let i = 0; i < peopleCenters.length; i++) {
      for (let j = i + 1; j < peopleCenters.length; j++) {
        let p1 = peopleCenters[i];
        let p2 = peopleCenters[j];
        let centerDist = dist(p1.x, p1.y, p2.x, p2.y);
        let hugThreshold = constrain((p1.width + p2.width) * 0.9, 140, 240);

        if (centerDist < hugThreshold) {
          return {
            detected: true,
            modeLabel: 'TWO-PERSON HUG',
            x: (p1.x + p2.x) * 0.5,
            y: (p1.y + p2.y) * 0.5 + 10,
            radius: constrain(max(p1.width, p2.width) * 1.15, 130, 180)
          };
        }
      }
    }
  }

  // 2. 單人雙臂環抱自己（Self-Hug）多條件寬容偵測（防遮擋）
  for (let pose of poses) {
    let ls = getPoseKeypoint(pose, 'left_shoulder', 'leftShoulder');
    let rs = getPoseKeypoint(pose, 'right_shoulder', 'rightShoulder');
    let le = getPoseKeypoint(pose, 'left_elbow', 'leftElbow');
    let re = getPoseKeypoint(pose, 'right_elbow', 'rightElbow');
    let lw = getPoseKeypoint(pose, 'left_wrist', 'leftWrist');
    let rw = getPoseKeypoint(pose, 'right_wrist', 'rightWrist');

    if (!ls || !rs) continue;
    if ((ls.confidence !== undefined && ls.confidence < 0.18) ||
        (rs.confidence !== undefined && rs.confidence < 0.18)) continue;

    let shoulderW = dist(ls.x, ls.y, rs.x, rs.y);
    if (shoulderW < 25) continue;

    let chestX = (ls.x + rs.x) * 0.5;
    let chestY = (ls.y + rs.y) * 0.5 + shoulderW * 0.32;

    let hasLW = lw && (lw.confidence === undefined || lw.confidence > 0.12);
    let hasRW = rw && (rw.confidence === undefined || rw.confidence > 0.12);
    let hasLE = le && (le.confidence === undefined || le.confidence > 0.15);
    let hasRE = re && (re.confidence === undefined || re.confidence > 0.15);

    let condCrossedWrists = false;
    if (hasLW && hasRW) {
      let lwToOppositeShoulder = dist(lw.x, lw.y, rs.x, rs.y);
      let rwToOppositeShoulder = dist(rw.x, rw.y, ls.x, ls.y);
      let lwToSameShoulder = dist(lw.x, lw.y, ls.x, ls.y);
      let rwToSameShoulder = dist(rw.x, rw.y, rs.x, rs.y);

      let isCrossed = (lwToOppositeShoulder < lwToSameShoulder * 1.15) &&
                      (rwToOppositeShoulder < rwToSameShoulder * 1.15) &&
                      (lw.y > min(ls.y, rs.y) - 20) &&
                      (rw.y > min(ls.y, rs.y) - 20);

      let wristsInTorso = (dist(lw.x, lw.y, chestX, chestY) < shoulderW * 0.85) &&
                          (dist(rw.x, rw.y, chestX, chestY) < shoulderW * 0.85);

      condCrossedWrists = isCrossed || wristsInTorso;
    }

    let condElbowsHugging = false;
    if (hasLE && hasRE) {
      let elbowSpan = dist(le.x, le.y, re.x, re.y);
      let elbowsNearChestY = (le.y > min(ls.y, rs.y) + shoulderW * 0.15) &&
                             (re.y > min(ls.y, rs.y) + shoulderW * 0.15) &&
                             (le.y < max(ls.y, rs.y) + shoulderW * 1.35) &&
                             (re.y < max(ls.y, rs.y) + shoulderW * 1.35);
      let wristCrossedOrTucked = (!hasLW || dist(lw.x, lw.y, rs.x, rs.y) < shoulderW * 0.95) &&
                                 (!hasRW || dist(rw.x, rw.y, ls.x, ls.y) < shoulderW * 0.95);

      if (elbowsNearChestY && elbowSpan < shoulderW * 1.28 && wristCrossedOrTucked) {
        condElbowsHugging = true;
      }
    }

    if (condCrossedWrists || condElbowsHugging) {
      return {
        detected: true,
        modeLabel: 'SELF-HUG',
        x: chestX,
        y: chestY,
        radius: constrain(shoulderW * 0.95, 115, 165)
      };
    }
  }

  return { detected: false };
}

function updateHugAndCircleRiver() {
  let res = detectHugGesture();

  if (res.detected) {
    hugState.lostFrames = 0;
    hugState.holdTimer++;
    hugState.modeLabel = res.modeLabel;

    if (!hugState.active) {
      hugState.active = true;
      hugState.x = res.x;
      hugState.y = res.y;
      hugState.radius = res.radius;
      hugState.orbitAngle = 0;

      let effect = new FineSandCherishEffect(hugState.x, hugState.y, 'rose', true);
      cherishEffects.push(effect);
      hugState.activeCherish = effect;

      ensureMinimumRiverWords(9);
    } else {
      hugState.x = lerp(hugState.x, res.x, 0.18);
      hugState.y = lerp(hugState.y, res.y, 0.18);
      hugState.radius = lerp(hugState.radius, res.radius, 0.12);
      hugState.orbitAngle += 0.018;

      if (hugState.activeCherish) {
        hugState.activeCherish.pos.set(hugState.x, hugState.y);
      }

      playMysticHugArpeggio();
    }
  } else if (hugState.active) {
    hugState.lostFrames++;
    hugState.orbitAngle += 0.018;

    if (hugState.lostFrames > 32) {
      releaseHugIntoStardust();
    } else {
      playMysticHugArpeggio();
    }
  }
}

function ensureMinimumRiverWords(minCount) {
  let currentWords = [];
  for (let rid in ribbons) {
    let r = ribbons[rid];
    for (let w of r.slots) if (w) currentWords.push(w);
    for (let g of r.ghosts) if (g && g.mode !== 'scattered' && g.mode !== 'stardust') currentWords.push(g);
  }

  let needed = minCount - currentWords.length;
  if (needed <= 0) return;

  if (!ribbons['hug_river_pool']) {
    ribbons['hug_river_pool'] = new WordRibbon('hug_river_pool', hugState.x, hugState.y);
  }
  let pool = ribbons['hug_river_pool'];
  for (let i = 0; i < needed; i++) {
    let angle = (TWO_PI / needed) * i;
    let w = new RibbonWord(nextBlessing(), random(22, 26));
    w.setAnchor(hugState.x + cos(angle) * (hugState.radius + 140), hugState.y + sin(angle) * (hugState.radius + 140), 0);
    pool.ghosts.push(w);
  }
}

function applyMagneticCircleRiver() {
  let allWords = [];

  for (let rid in ribbons) {
    let r = ribbons[rid];
    for (let k = 0; k < r.slots.length; k++) {
      if (r.slots[k]) allWords.push(r.slots[k]);
    }
    for (let g of r.ghosts) {
      if (g && g.mode !== 'scattered' && g.mode !== 'stardust') {
        allWords.push(g);
      }
    }
  }

  let total = allWords.length;
  if (total === 0) return;

  for (let i = 0; i < total; i++) {
    let w = allWords[i];
    let theta = hugState.orbitAngle + (TWO_PI / total) * i;
    let targetX = hugState.x + cos(theta) * hugState.radius;
    let targetY = hugState.y + sin(theta) * hugState.radius;

    let tangentAngle = theta + HALF_PI;
    if (tangentAngle > HALF_PI) tangentAngle -= PI;
    if (tangentAngle < -HALF_PI) tangentAngle += PI;

    w.setMagnetTarget(targetX, targetY, tangentAngle);
  }
}

function drawSubtleCircleSparkles() {
  let t = frameCount;
  let steps = 48;

  beginSand(GOLD);
  for (let i = 0; i < steps; i++) {
    let a = hugState.orbitAngle * 1.5 + (TWO_PI / steps) * i;
    let r = hugState.radius + sin(t * 0.06 + i * 0.8) * 6;
    let gx = hugState.x + cos(a) * r;
    let gy = hugState.y + sin(a) * r;
    let alpha = 28 + 25 * sin(t * 0.1 + i);
    sandDot(gx, gy, 1.2, alpha);
  }
  endSand();

  beginSand(SILVER);
  for (let i = 0; i < steps; i++) {
    let a = -hugState.orbitAngle * 1.1 + (TWO_PI / steps) * i + 0.06;
    let r = hugState.radius + cos(t * 0.05 + i * 1.1) * 8;
    let sx = hugState.x + cos(a) * r;
    let sy = hugState.y + sin(a) * r;
    let alpha = 24 + 22 * cos(t * 0.09 + i * 1.4);
    sandDot(sx, sy, 1.1, alpha);
  }
  endSand();
}

function releaseHugIntoStardust() {
  hugState.active = false;
  hugState.holdTimer = 0;
  hugState.lostFrames = 0;

  if (hugState.activeCherish) {
    hugState.activeCherish.releaseToStardust();
    hugState.activeCherish = null;
  }

  for (let rid in ribbons) {
    let r = ribbons[rid];
    for (let k = 0; k < r.slots.length; k++) {
      let w = r.slots[k];
      if (w) {
        w.scatterStardust(hugState.x, hugState.y);
        r.ghosts.push(w);
        r.slots[k] = null;
      }
    }
    for (let g of r.ghosts) {
      if (g && g.magnetized) {
        g.scatterStardust(hugState.x, hugState.y);
      }
    }
  }

  playWindChimeChord();
}

function updateShadowLayer() {
  shadowLayer.fill(BG_H, BG_S, BG_B, 24);
  shadowLayer.rect(0, 0, width, height);
  
  if (video.width > 0) {
    let smallFrame = video.get();
    smallFrame.resize(100, 75);
    smallFrame.loadPixels();
    prevFrame.loadPixels();
    
    let cellW = width / 100;
    let cellH = height / 75;
    
    if (smallFrame.pixels.length > 0 && prevFrame.pixels.length > 0) {
      for (let y = 0; y < 75; y++) {
        for (let x = 0; x < 100; x++) {
          let mirrorX = 100 - 1 - x;
          let index = (mirrorX + y * 100) * 4;
          
          let diff = abs(smallFrame.pixels[index + 1] - prevFrame.pixels[index + 1]);
          if (diff > 32) {
            let sx = x * cellW + cellW / 2;
            let sy = y * cellH + cellH / 2;
            let sandAlpha = map(diff, 32, 150, 2, 8, true);
            shadowLayer.fill(25, 55, 42, sandAlpha);
            shadowLayer.rect(sx, sy, 1.3, 1.3);
          }
        }
      }
    }
    prevFrame.copy(smallFrame, 0, 0, 100, 75, 0, 0, 100, 75);
  }
}

// =========================================================================
// Tone.js 溫潤深邃、悶感神秘低頻空間聲響引擎
// =========================================================================
async function initToneEngine() {
  if (typeof Tone === 'undefined' || toneReady || toneInitializing) return;
  toneInitializing = true;

  try {
    await Tone.start();
    if (Tone.context.state !== 'running') {
      await Tone.context.resume();
    }

    // 1. 深邃空間殘響
    const reverb = new Tone.Reverb({
      decay: 6.0,
      wet: 0.55
    }).toDestination();
    await reverb.generate();

    // 2. 柔和乒乓延遲
    const delay = new Tone.PingPongDelay({
      delayTime: "4n.",
      feedback: 0.35,
      wet: 0.3
    }).connect(reverb);

    // 3. 重度低通濾波器（620Hz），濾掉所有尖銳高頻，讓聲音更悶、更溫潤神秘
    const warmFilter = new Tone.Filter({
      frequency: 620,
      type: "lowpass",
      rolloff: -24
    }).connect(delay);

    // 4. 烏德琴 / 溫暖合成撥弦
    oudSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: {
        type: "fmsine",
        modulationType: "sine",
        modulationIndex: 0.65,
        harmonicity: 1
      },
      envelope: {
        attack: 0.05,
        decay: 0.7,
        sustain: 0.2,
        release: 2.5
      },
      volume: -3
    }).connect(warmFilter);

    // 5. 深沉神秘底層和弦墊音（Pad）
    padSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: {
        type: "sine"
      },
      envelope: {
        attack: 0.9,
        decay: 1.5,
        sustain: 0.5,
        release: 4.0
      },
      volume: -8
    }).connect(warmFilter);

    // 6. 溫潤陶製風鈴（低頻泛音神秘而不刺耳）
    chimeSynth = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 2.5,
      modulationIndex: 1.8,
      oscillator: { type: "sine" },
      envelope: {
        attack: 0.04,
        decay: 2.2,
        sustain: 0.05,
        release: 3.8
      },
      modulation: { type: "sine" },
      modulationEnvelope: {
        attack: 0.05,
        decay: 0.8,
        sustain: 0,
        release: 1.5
      },
      volume: -4
    }).connect(warmFilter);

    toneReady = true;

    // 啟動時彈奏一組低沉溫暖的神秘雙音提示
    let now = Tone.now();
    oudSynth.triggerAttackRelease("D3", "4n", now, 0.75);
    oudSynth.triggerAttackRelease("A3", "2n", now + 0.16, 0.75);
  } catch (err) {
    console.error("Tone.js 啟動失敗：", err);
  } finally {
    toneInitializing = false;
  }
}

function playFlowingNote(yPos, isCollision) {
  if (!toneReady || !oudSynth || hugState.active) return;

  let now = Tone.now();
  if (now - lastNoteTime < 0.22) return;
  lastNoteTime = now;

  let idx = floor(map(yPos, height, 0, 0, smoothHijazScale.length - 1, true));
  idx = constrain(idx + floor(random(-1, 2)), 0, smoothHijazScale.length - 1);
  let note = smoothHijazScale[idx];

  if (isCollision) {
    let thirdIdx = constrain(idx + 2, 0, smoothHijazScale.length - 1);
    oudSynth.triggerAttackRelease([note, smoothHijazScale[thirdIdx]], "2n", now, 0.7);
  } else {
    oudSynth.triggerAttackRelease(note, "4n", now, random(0.45, 0.68));
  }
}

function playCherishChord() {
  if (!toneReady || !oudSynth || !padSynth) return;

  let now = Tone.now();
  padSynth.triggerAttackRelease(["D3", "A3", "Eb4", "F#4"], "2m", now, 0.65);

  let arpNotes = ["D4", "Eb4", "F#4", "G4", "A4", "Bb4"];
  arpNotes.forEach((n, i) => {
    oudSynth.triggerAttackRelease(n, "2n", now + i * 0.15, 0.6 - i * 0.03);
  });
}

// 擁抱進行中：溫潤悶感、帶神秘張力的流動琶音
function playMysticHugArpeggio() {
  if (!toneReady || !oudSynth) return;

  let now = Tone.now();
  if (now - lastArpTime < 0.14) return;
  lastArpTime = now;

  let note = mysticHugArpNotes[arpStep % mysticHugArpNotes.length];
  arpStep++;

  oudSynth.triggerAttackRelease(note, "8n", now, random(0.55, 0.75));

  if (arpStep % 12 === 1 && padSynth) {
    padSynth.triggerAttackRelease(["D3", "A3", "Eb4", "F#4"], "1m", now, 0.55);
  }
}

// 放開擁抱瞬間：低八度溫潤、神秘空靈的風鈴和弦
function playWindChimeChord() {
  if (!toneReady) return;

  let now = Tone.now();
  if (padSynth) {
    padSynth.triggerAttackRelease(["D3", "A3", "F#4", "Bb4"], "2m", now, 0.5);
  }

  let mysticChimeNotes = ["D4", "F#4", "A4", "Bb4", "D5", "Eb5", "F#5"];
  mysticChimeNotes.forEach((n, i) => {
    let offset = i * 0.11 + random(0, 0.03);
    if (chimeSynth) {
      chimeSynth.triggerAttackRelease(n, "1n", now + offset, random(0.5, 0.72));
    } else if (oudSynth) {
      oudSynth.triggerAttackRelease(n, "1n", now + offset, 0.55);
    }
  });
}

function mousePressed() {
  initToneEngine();
}

function keyPressed() {
  initToneEngine();
}

// =========================================================================
// 【字串】WordRibbon
// =========================================================================
class WordRibbon {
  constructor(id, x, y) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.trail = [{ x: x, y: y, seg: 0 }];
    this.trailLen = 0;
    this.slots = new Array(RIBBON_MAX_WORDS).fill(null);
    this.ghosts = [];
    this.speed = 0;
    this.idleFrames = 0;
    this.tracking = true;
    this.seed = random(TWO_PI);
    this.px = [];
    this.py = [];
    this.cum = [];
    this.total = 0;
  }

  moveHead(rawX, rawY) {
    if (dist(rawX, rawY, this.x, this.y) > 160) {
      this.x = rawX;
      this.y = rawY;
      this.trail = [{ x: rawX, y: rawY, seg: 0 }];
      this.trailLen = 0;
      for (let k = 0; k < this.slots.length; k++) {
        if (this.slots[k]) this.releaseSlot(k);
      }
      return;
    }

    let nx = lerp(this.x, rawX, 0.32);
    let ny = lerp(this.y, rawY, 0.32);
    let moved = dist(nx, ny, this.x, this.y);
    this.x = nx;
    this.y = ny;
    this.speed = lerp(this.speed, moved, 0.12);

    let last = this.trail[this.trail.length - 1];
    let step = dist(this.x, this.y, last.x, last.y);
    if (step >= 5 && this.speed > 0.8) {
      this.trail.push({ x: this.x, y: this.y, seg: step });
      this.trailLen += step;
      let maxLen = (RIBBON_MAX_WORDS + 1) * RIBBON_SPACING;
      while (this.trailLen > maxLen && this.trail.length > 2) {
        this.trailLen -= this.trail[1].seg;
        this.trail.shift();
      }
    }
  }

  buildPath() {
    let pts = this.trail.slice();
    let last = pts[pts.length - 1];
    if (dist(this.x, this.y, last.x, last.y) > 0.5) {
      pts.push({ x: this.x, y: this.y });
    }
    this.px = [];
    this.py = [];
    this.cum = [];
    let acc = 0;
    for (let i = pts.length - 1; i >= 0; i--) {
      if (i < pts.length - 1) {
        acc += dist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      }
      this.px.push(pts[i].x);
      this.py.push(pts[i].y);
      this.cum.push(acc);
    }
    this.total = acc;
  }

  pointAt(d) {
    let n = this.cum.length;
    for (let i = 1; i < n; i++) {
      if (this.cum[i] >= d) {
        let seg = this.cum[i] - this.cum[i - 1];
        let t = seg > 0 ? (d - this.cum[i - 1]) / seg : 0;
        return { x: lerp(this.px[i - 1], this.px[i], t), y: lerp(this.py[i - 1], this.py[i], t) };
      }
    }
    return { x: this.px[n - 1], y: this.py[n - 1] };
  }

  angleAt(d) {
    let newer = this.pointAt(max(d - 14, 0));
    let older = this.pointAt(d + 14);
    let ang = atan2(newer.y - older.y, newer.x - older.x);
    if (ang > HALF_PI) ang -= PI;
    if (ang < -HALF_PI) ang += PI;
    return ang;
  }

  releaseSlot(k) {
    if (hugState.active) return;
    let w = this.slots[k];
    if (!w) return;
    w.startDissolve();
    this.ghosts.push(w);
    this.slots[k] = null;
  }

  scatterSlot(k, repelPoint) {
    if (hugState.active) return;
    let w = this.slots[k];
    if (!w) return;
    w.scatterRed(repelPoint);
    this.ghosts.push(w);
    this.slots[k] = null;
  }

  isEmpty() {
    return this.ghosts.length === 0 && this.slots.every(s => s === null);
  }

  update() {
    if (!hugState.active) {
      if (!this.tracking) this.speed = lerp(this.speed, 0, 0.12);
      let moving = this.tracking && this.speed > 0.8;
      if (moving) this.idleFrames = 0;
      else this.idleFrames++;

      this.buildPath();

      for (let k = 0; k < this.slots.length; k++) {
        let d = (k + 0.6) * RIBBON_SPACING;
        if (this.total < d) continue;

        let w = this.slots[k];
        if (!w && moving) {
          w = new RibbonWord(nextBlessing(), random(22, 26));
          this.slots[k] = w;
          playFlowingNote(this.y, false);
        }
        if (w) {
          let p = this.pointAt(d);
          w.setAnchor(p.x, p.y, this.angleAt(d));
        }
      }

      for (let k = 0; k < this.slots.length; k++) {
        let w = this.slots[k];
        if (w && w.age > w.lifespan) this.releaseSlot(k);
      }

      if (this.idleFrames > 30 && this.idleFrames % 8 === 0) {
        for (let k = this.slots.length - 1; k >= 0; k--) {
          if (this.slots[k]) {
            this.releaseSlot(k);
            break;
          }
        }
      }

      if (this.idleFrames > 30 && this.slots.every(s => s === null)) {
        this.trail = [{ x: this.x, y: this.y, seg: 0 }];
        this.trailLen = 0;
      }
    }

    for (let w of this.slots) {
      if (w) w.update();
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      this.ghosts[i].update();
      if (this.ghosts[i].isGone()) this.ghosts.splice(i, 1);
    }
  }

  drawThread() {
    if (hugState.active) return;
    let lastK = -1;
    for (let k = 0; k < this.slots.length; k++) {
      if (this.slots[k]) lastK = k;
    }
    if (lastK < 0) return;

    let reach = (lastK + 1) * RIBBON_SPACING;
    let t = frameCount;
    beginSand(BROWN);
    for (let d = 4; d < min(reach, this.total); d += 6) {
      let p = this.pointAt(d);
      let fade = 1 - d / reach;
      let jx = sin(t * 0.05 + d * 0.15 + this.seed) * 1.4;
      let jy = cos(t * 0.045 + d * 0.13 + this.seed) * 1.4;
      sandDot(p.x + jx, p.y + jy, 1, 28 * fade);
    }
    endSand();
  }

  display() {
    this.drawThread();
    for (let k = 0; k < this.slots.length; k++) {
      let w = this.slots[k];
      let factor = hugState.active ? 1.0 : lerp(1, 0.45, k / (RIBBON_MAX_WORDS - 1));
      if (w) w.display(factor);
    }
    for (let g of this.ghosts) {
      g.display(1);
    }
  }
}

// =========================================================================
// 【單詞】RibbonWord
// =========================================================================
class RibbonWord {
  constructor(word, fontSize) {
    this.age = 0;
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    this.placed = false;
    this.mode = 'live';
    this.magnetized = false;
    this.sway = random(TWO_PI);
    this.lifespan = random(420, 720);
    this.grains = [];

    let pts = getWordPoints(word, fontSize);
    for (let pt of pts) {
      let delay = random(0, 26);
      let riseDur = random(26, 46);
      this.grains.push({
        lx: pt.lx + random(-0.2, 0.2),
        ly: pt.ly + random(-0.2, 0.2),
        sx: pt.lx + random(-9, 9),
        sy: pt.ly + random(26, 70),
        px: pt.lx,
        py: pt.ly + 50,
        vx: random(-0.2, 0.35),
        vy: random(-0.7, -0.15),
        size: random(0.85, 1.2),
        alpha: 0,
        maxAlpha: random(88, 100),
        delay: delay,
        riseDur: riseDur,
        twinkle: random(TWO_PI),
        drift: false,
        driftAt: 0,
        isStarGold: random() < 0.4
      });
    }
  }

  setAnchor(x, y, angle) {
    if (this.magnetized) return;
    if (!this.placed) {
      this.x = x;
      this.y = y;
      this.angle = angle;
      this.placed = true;
      return;
    }
    this.x = lerp(this.x, x, 0.35);
    this.y = lerp(this.y, y, 0.35);
    if (abs(angle - this.angle) > 1.5) this.angle = angle;
    else this.angle = lerp(this.angle, angle, 0.2);
  }

  setMagnetTarget(tx, ty, targetAngle) {
    this.magnetized = true;
    this.placed = true;
    this.mode = 'live';

    this.x = lerp(this.x, tx, 0.16);
    this.y = lerp(this.y, ty, 0.16);

    let diff = targetAngle - this.angle;
    while (diff > PI) diff -= TWO_PI;
    while (diff < -PI) diff += TWO_PI;
    this.angle += diff * 0.16;

    for (let g of this.grains) {
      g.drift = false;
      g.px = lerp(g.px, g.lx, 0.22);
      g.py = lerp(g.py, g.ly, 0.22);
      g.alpha = lerp(g.alpha, g.maxAlpha, 0.2);
    }
  }

  startDissolve() {
    if (this.magnetized || hugState.active) return;
    this.mode = 'dissolving';
    for (let g of this.grains) {
      g.driftAt = this.age + random(0, 30) + map(g.ly, -14, 14, 0, 20);
    }
  }

  scatterRed(repelPoint) {
    if (this.magnetized || hugState.active) return;
    this.mode = 'scattered';
    let pushDir = createVector(this.x - repelPoint.x, this.y - repelPoint.y);
    if (pushDir.mag() === 0) pushDir = p5.Vector.random2D();
    pushDir.normalize();

    for (let g of this.grains) {
      g.drift = true;
      let speed = random(1.4, 4.8);
      let dir = pushDir.copy().rotate(random(-0.85, 0.85));
      dir.rotate(-this.angle);
      g.vx = dir.x * speed + random(-0.5, 0.5);
      g.vy = dir.y * speed + random(-1.1, 0.2);
      g.alpha = g.alpha > 0 ? 100 : 0;
    }
  }

  scatterStardust(centerX, centerY) {
    this.magnetized = false;
    this.mode = 'stardust';
    let radial = createVector(this.x - centerX, this.y - centerY);
    if (radial.mag() === 0) radial = p5.Vector.random2D();
    radial.normalize();

    for (let g of this.grains) {
      g.drift = true;
      let burstSpeed = random(0.5, 2.2);
      let dir = radial.copy().rotate(random(-1.1, 1.1));
      dir.rotate(-this.angle);
      g.vx = dir.x * burstSpeed + random(-0.5, 1.1);
      g.vy = dir.y * burstSpeed + random(-1.7, -0.35);
      g.alpha = max(g.alpha, 90);
    }
  }

  update() {
    if (this.magnetized) {
      for (let g of this.grains) {
        g.drift = false;
        g.px = lerp(g.px, g.lx + sin(frameCount * 0.05 + g.twinkle) * 0.35, 0.2);
        g.py = lerp(g.py, g.ly + cos(frameCount * 0.045 + g.twinkle) * 0.35, 0.2);
        g.alpha = lerp(g.alpha, g.maxAlpha, 0.2);
      }
      return;
    }

    this.age++;
    for (let g of this.grains) {
      if (this.mode === 'scattered') {
        g.px += g.vx;
        g.py += g.vy;
        g.vx *= 0.96;
        g.vy *= 0.96;
        g.alpha -= 1.45;
        continue;
      }

      if (this.mode === 'stardust') {
        let wind = noise(g.twinkle, frameCount * 0.02) - 0.35;
        g.px += g.vx + wind * 1.15;
        g.py += g.vy;
        g.vx *= 0.985;
        g.vy -= 0.012;
        g.alpha -= random(0.65, 1.1);
        continue;
      }

      if (this.mode === 'dissolving' && !g.drift && this.age >= g.driftAt) {
        g.drift = true;
      }

      if (!g.drift) {
        let t = constrain((this.age - g.delay) / g.riseDur, 0, 1);
        let e = 1 - pow(1 - t, 3);
        let curve = (1 - e) * sin(this.age * 0.09 + g.twinkle) * 7;
        g.px = lerp(g.sx, g.lx, e) + curve;
        g.py = lerp(g.sy, g.ly, e);
        if (t >= 1) {
          g.px += sin(this.age * 0.04 + g.twinkle) * 0.4;
          g.py += cos(this.age * 0.035 + g.twinkle) * 0.4;
        }
        g.alpha = g.maxAlpha * constrain(t * 1.8, 0, 1);
      } else {
        let w = noise(g.twinkle, this.age * 0.015) - 0.5;
        g.px += g.vx + w * 0.8 + sin(this.age * 0.05 + g.twinkle) * 0.15;
        g.py += g.vy;
        g.vy -= 0.006;
        g.alpha -= 0.95;
      }
    }
  }

  isGone() {
    if (this.magnetized) return false;
    return this.mode !== 'live' && this.grains.every(g => g.drift && g.alpha <= 0);
  }

  display(factor) {
    if (!this.placed) return;
    let rgb = (this.mode === 'scattered') ? RED : BROWN;

    push();
    translate(this.x, this.y);
    rotate(this.angle + sin(frameCount * 0.03 + this.sway) * 0.03);

    if (this.magnetized) {
      beginSand(GOLD);
      for (let i = 0; i < this.grains.length; i += 4) {
        let g = this.grains[i];
        if (g.alpha <= 0) continue;
        let glow = 0.5 + 0.5 * sin(frameCount * 0.14 + g.twinkle);
        sandDot(g.px + random(-1.2, 1.2), g.py + random(-1.2, 1.2), g.size * 1.4, 28 * glow);
      }
      endSand();
    }

    beginSand(rgb);
    for (let g of this.grains) {
      if (g.alpha <= 0) continue;
      let flicker = 0.78 + 0.22 * sin(frameCount * 0.22 + g.twinkle);
      sandDot(g.px, g.py, g.size, g.alpha * flicker * factor);
    }
    endSand();

    if (this.mode === 'stardust') {
      beginSand(GOLD);
      for (let g of this.grains) {
        if (g.alpha <= 0 || !g.isStarGold) continue;
        let sparkle = 0.4 + 0.6 * sin(frameCount * 0.35 + g.twinkle);
        sandDot(g.px, g.py, g.size * 1.35, g.alpha * sparkle);
      }
      endSand();
    }

    pop();
  }
}

// =========================================================================
// 【中心大字】FineSandCherishEffect
// =========================================================================
class FineSandCherishEffect {
  constructor(x, y, theme = 'indigo', holdWhileHugging = false) {
    this.pos = createVector(x, y);
    this.theme = theme;
    this.holdWhileHugging = holdWhileHugging;
    this.released = false;
    this.age = 0;
    this.grains = [];
    this.aura = [];

    let rawPoints = sampleArabicWordToFineSand('تقدير', 'Amiri, serif', 86, true, 2);

    for (let pt of rawPoints) {
      this.grains.push({
        targetX: pt.lx,
        targetY: pt.ly,
        startX: random(-35, 35),
        startY: random(40, 120),
        offsetX: 0,
        offsetY: 0,
        delay: random(0, 20),
        riseDur: random(28, 48),
        vx: random(-0.6, 0.9),
        vy: random(-1.6, -0.4),
        size: random(1.1, 1.6),
        alpha: 0,
        maxAlpha: random(94, 100),
        dissolveFrame: map(pt.ly, -46, 46, 120, 200) + random(-15, 15),
        twinkle: random(TWO_PI)
      });
    }
  }

  releaseToStardust() {
    this.holdWhileHugging = false;
    this.released = true;
    for (let g of this.grains) {
      g.vx = random(-0.9, 1.4);
      g.vy = random(-1.9, -0.45);
    }
  }

  emitAura(count, burst) {
    let rx = 100;
    let ry = 42;
    for (let i = 0; i < count; i++) {
      let a = random(TWO_PI);
      let f = random(0.85, 1.15);
      let nx = cos(a) / rx;
      let ny = sin(a) / ry;
      let nm = sqrt(nx * nx + ny * ny);
      nx /= nm;
      ny /= nm;
      let sp = burst ? random(0.8, 1.9) : random(0.2, 0.65);
      let swirl = random(-0.2, 0.2);
      this.aura.push({
        x: cos(a) * rx * f,
        y: sin(a) * ry * f,
        vx: nx * sp - ny * swirl,
        vy: ny * sp + nx * swirl,
        life: 0,
        maxLife: random(65, 115),
        size: random(0.9, 1.6),
        twinkle: random(TWO_PI)
      });
    }
  }

  update() {
    this.age++;

    for (let g of this.grains) {
      let shouldDissolve = this.released || (!this.holdWhileHugging && this.age >= g.dissolveFrame);

      if (!shouldDissolve) {
        let t = constrain((this.age - g.delay) / g.riseDur, 0, 1);
        let e = 1 - pow(1 - t, 3);
        g.offsetX = g.startX * (1 - e) + sin(this.age * 0.07 + g.twinkle) * (1 - e) * 4;
        g.offsetY = g.startY * (1 - e);
        if (t >= 1) {
          g.offsetX += sin(this.age * 0.04 + g.twinkle) * 0.45;
          g.offsetY += cos(this.age * 0.035 + g.twinkle) * 0.45;
        }
        g.alpha = g.maxAlpha * constrain(t * 2.0, 0, 1);
      } else {
        let w = noise(g.twinkle, this.age * 0.018) - 0.35;
        g.offsetX += g.vx + w * 0.95 + sin(this.age * 0.05 + g.twinkle) * 0.2;
        g.offsetY += g.vy;
        g.vy -= 0.01;
        g.alpha -= 0.9;
      }
    }

    if (this.holdWhileHugging) {
      if (this.age % 3 === 0) this.emitAura(2, false);
      if (this.age === 20) this.emitAura(55, true);
    } else {
      if (this.age > 8 && this.age < 170 && !this.released) this.emitAura(2, false);
      if (this.age === 30) this.emitAura(55, true);
    }

    for (let i = this.aura.length - 1; i >= 0; i--) {
      let p = this.aura[i];
      p.life++;
      p.x += p.vx + (noise(p.twinkle, this.age * 0.012) - 0.5) * 0.3;
      p.y += p.vy + (noise(p.twinkle + 50, this.age * 0.012) - 0.5) * 0.3;
      p.vx *= 0.985;
      p.vy *= 0.985;
      if (p.life >= p.maxLife) this.aura.splice(i, 1);
    }
  }

  display() {
    let rgb = (this.theme === 'rose') ? ROSE : INDIGO;

    push();
    translate(this.pos.x, this.pos.y);

    beginSand(rgb);
    for (let p of this.aura) {
      let env = sin(PI * p.life / p.maxLife);
      let flicker = 0.75 + 0.25 * sin(this.age * 0.2 + p.twinkle);
      sandDot(p.x, p.y, p.size, 45 * env * flicker);
    }
    for (let g of this.grains) {
      if (g.alpha <= 0) continue;
      let flicker = 0.78 + 0.22 * sin(this.age * 0.24 + g.twinkle);
      sandDot(g.targetX + g.offsetX, g.targetY + g.offsetY, g.size, g.alpha * flicker);
    }
    endSand();

    pop();
  }

  isDead() {
    if (this.holdWhileHugging) return false;
    return this.age > 60 && this.aura.length === 0 && this.grains.every(g => g.alpha <= 0);
  }
}