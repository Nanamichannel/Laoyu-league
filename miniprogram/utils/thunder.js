// zjPolaris 极简流畅 30 FPS 雷霆彩蛋引擎：零 shadowBlur、零频繁 clip、完整露出主图、双瞳高压电眼横扫

var EYE_COORDS = {
  p1: [
    { x: 0.3693, y: 0.5696 },
    { x: 0.6046, y: 0.5801 }
  ],
  p2: [
    { x: 0.4006, y: 0.524 },
    { x: 0.5713, y: 0.5316 }
  ]
};

function normalizeName(name) {
  return String(name || '').trim().toLowerCase();
}

function shouldTriggerThunder(targetName, currentPlayerName, fromSource) {
  if (fromSource !== 'ranking_players') return false;
  if (normalizeName(targetName) !== 'zjpolaris') return false;
  if (normalizeName(currentPlayerName) === 'zjpolaris') return false;
  return true;
}

function buildQuickArc(ctx, x1, y1, x2, y2, displace, color, width, alpha) {
  // 轻量 8 段锯齿电弧（无递归、无 shadowBlur）
  var pts = [{ x: x1, y: y1 }];
  var steps = 7;
  var i;
  for (i = 1; i < steps; i++) {
    var t = i / steps;
    pts.push({
      x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * displace,
      y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * displace * 0.5
    });
  }
  pts.push({ x: x2, y: y2 });

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.globalAlpha = alpha * 0.55;
  ctx.strokeStyle = color;
  ctx.lineWidth = width * 2.4;
  ctx.stroke();

  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.2, width * 0.85);
  ctx.stroke();
  ctx.restore();
}

function drawCleanPortrait(ctx, img, loaded, cx, cy, size, rot, borderColor, alpha, label) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.globalAlpha = alpha;

  var half = size * 0.5;
  if (loaded && img) {
    ctx.drawImage(img, -half, -half, size, size);
  } else {
    ctx.fillStyle = '#1E1548';
    ctx.fillRect(-half, -half, size, size);
  }

  // 双层简洁亮框（替代高耗时的 shadowBlur + clip）
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = Math.max(2, size * 0.032);
  ctx.strokeRect(-half, -half, size, size);

  if (label) {
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(7, 11, 30, 0.85)';
    ctx.fillRect(-34, half + 2, 68, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, 0, half + 14);
  }
  ctx.restore();
}

function drawEyeFlare(ctx, ex, ey, r, outerColor, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha * 0.45;
  ctx.fillStyle = outerColor;
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(ex, ey, r * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCleanLaser(ctx, x1, y1, x2, y2, outerColor, midColor, alpha) {
  ctx.save();
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.globalAlpha = alpha * 0.38;
  ctx.strokeStyle = outerColor;
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.globalAlpha = alpha * 0.85;
  ctx.strokeStyle = midColor;
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

function computePupilPos(faceX, faceY, faceSize, faceRot, eyeRatio) {
  var lx = (eyeRatio.x - 0.5) * faceSize;
  var ly = (eyeRatio.y - 0.5) * faceSize;
  var cosR = Math.cos(faceRot);
  var sinR = Math.sin(faceRot);
  return {
    x: faceX + lx * cosR - ly * sinR,
    y: faceY + lx * sinR + ly * cosR
  };
}

function playThunderCanvas(canvas, width, height, dpr, onDone) {
  if (!canvas || !width || !height) {
    if (onDone) onDone();
    return function () {};
  }

  // 限制最大 DPR 到 1.5 并锁定 30 FPS，保证低端机也丝滑流畅
  var scale = Math.min(dpr || 2, 1.5);
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  var ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  var active = true;
  var rafId = 0;
  var startTime = Date.now();
  var lastDrawTime = 0;
  var FRAME_INTERVAL = 33; // ~30 FPS
  var TOTAL_MS = 3200;

  var img1 = canvas.createImage();
  var img2 = canvas.createImage();
  var img1Loaded = false;
  var img2Loaded = false;
  img1.onload = function () { img1Loaded = true; };
  img2.onload = function () { img2Loaded = true; };
  img1.src = '/assets/polaris_1.jpg';
  img2.src = '/assets/polaris_2.jpg';

  var cx = width * 0.5;
  var cy = height * 0.34;

  // 5 张外围轻量乱飘照片（分布在四周，尽量不遮挡正中心主脸）
  var flyers = [
    { useP2: false, x: width * 0.14, y: height * 0.12, vx: 3.1, vy: 2.3, size: 54, rot: 0.1, rotSpeed: 0.05, border: '#4DF3FF', label: '⚡高压凝视' },
    { useP2: true,  x: width * 0.86, y: height * 0.14, vx: -2.9, vy: 2.6, size: 54, rot: -0.2, rotSpeed: -0.06, border: '#F472B6', label: '美颜觉醒' },
    { useP2: false, x: width * 0.16, y: height * 0.72, vx: 3.4, vy: -2.5, size: 58, rot: 0.3, rotSpeed: 0.07, border: '#FDE047', label: '别看了' },
    { useP2: true,  x: width * 0.84, y: height * 0.74, vx: -3.2, vy: -2.2, size: 56, rot: -0.1, rotSpeed: -0.05, border: '#C084FC', label: '' },
    { useP2: false, x: width * 0.5,  y: height * 0.84, vx: 2.8, vy: -3.0, size: 52, rot: 0.0, rotSpeed: 0.08, border: '#38BDF8', label: '' }
  ];

  // 轻量火花池（上限 24 颗，用 fillRect 绘制）
  var sparks = [];
  var sparkColors = ['#FFFFFF', '#67E8F9', '#FF3B6B', '#FDE047', '#F472B6'];
  var flashAlpha = 0.65;
  var morphed = false;

  function addSparks(sx, sy, count) {
    for (var i = 0; i < count; i++) {
      if (sparks.length >= 24) sparks.shift();
      var ang = Math.random() * Math.PI * 2;
      var spd = 3 + Math.random() * 7;
      sparks.push({
        x: sx,
        y: sy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.5,
        life: 0,
        maxLife: 320,
        color: sparkColors[Math.floor(Math.random() * sparkColors.length)]
      });
    }
  }

  function frame() {
    if (!active) return;
    var now = Date.now();
    if (lastDrawTime && (now - lastDrawTime) < FRAME_INTERVAL) {
      rafId = canvas.requestAnimationFrame(frame);
      return;
    }
    var dt = lastDrawTime ? Math.min(66, now - lastDrawTime) : 33;
    lastDrawTime = now;
    var elapsed = now - startTime;

    if (elapsed >= 1600 && !morphed) {
      morphed = true;
      flashAlpha = 0.72;
      addSparks(cx, cy, 12);
    }

    ctx.clearRect(0, 0, width, height);

    var globalFade = elapsed > 2750 ? Math.max(0, 1 - (elapsed - 2750) / 450) : 1;

    // 简洁半透明夜幕底色，衬托主体照片
    ctx.fillStyle = 'rgba(8, 12, 28, ' + (0.46 * globalFade).toFixed(3) + ')';
    ctx.fillRect(0, 0, width, height);

    if (flashAlpha > 0.02) {
      ctx.fillStyle = 'rgba(210, 245, 255, ' + (flashAlpha * 0.48).toFixed(3) + ')';
      ctx.fillRect(0, 0, width, height);
      flashAlpha *= 0.74;
    }

    // 1) 5 张边缘乱飘小图（绕外圈弹跳，不挡主脸）
    var step = dt / 33;
    for (var fi = 0; fi < flyers.length; fi++) {
      var fl = flyers[fi];
      fl.x += fl.vx * step;
      fl.y += fl.vy * step;
      fl.rot += fl.rotSpeed * step;

      var pad = fl.size * 0.55;
      if (fl.x < pad) { fl.x = pad; fl.vx = Math.abs(fl.vx); }
      else if (fl.x > width - pad) { fl.x = width - pad; fl.vx = -Math.abs(fl.vx); }
      if (fl.y < pad) { fl.y = pad; fl.vy = Math.abs(fl.vy); }
      else if (fl.y > height - pad) { fl.y = height - pad; fl.vy = -Math.abs(fl.vy); }

      drawCleanPortrait(
        ctx,
        fl.useP2 ? img2 : img1,
        fl.useP2 ? img2Loaded : img1Loaded,
        fl.x, fl.y, fl.size, fl.rot, fl.border, 0.9 * globalFade, fl.label
      );
    }

    // 2) 中央大主图（完整露头露肩，绝不遮挡！）
    var isPhase2 = elapsed >= 1600;
    var popProg = Math.min(1, elapsed / 220);
    var popEase = 1 - Math.pow(1 - popProg, 2);
    var morphBump = isPhase2 && elapsed < 1850 ? (1 + (1 - (elapsed - 1600) / 250) * 0.08) : 1;
    var faceSize = Math.min(width * 0.64, 240) * (0.55 + 0.45 * popEase) * morphBump;
    var faceX = cx;
    var faceY = cy + Math.sin(elapsed * 0.008) * 4;
    var faceRot = Math.sin(elapsed * 0.006) * 0.05;

    drawCleanPortrait(
      ctx,
      isPhase2 ? img2 : img1,
      isPhase2 ? img2Loaded : img1Loaded,
      faceX, faceY, faceSize, faceRot,
      isPhase2 ? '#F472B6' : '#4DF3FF',
      globalFade, ''
    );

    // 3) 300ms ~ 2850ms：双眼亮瞳 + 高压激光向下半屏左右横扫
    if (elapsed >= 260 && elapsed <= 2850) {
      var eyePair = isPhase2 ? EYE_COORDS.p2 : EYE_COORDS.p1;
      var leftEye = computePupilPos(faceX, faceY, faceSize, faceRot, eyePair[0]);
      var rightEye = computePupilPos(faceX, faceY, faceSize, faceRot, eyePair[1]);

      var beamOuter = isPhase2 ? '#EC4899' : '#FF2E63';
      var beamMid = isPhase2 ? '#FDE047' : '#38BDF8';

      drawEyeFlare(ctx, leftEye.x, leftEye.y, 12, beamOuter, globalFade);
      drawEyeFlare(ctx, rightEye.x, rightEye.y, 12, beamOuter, globalFade);

      var sweepPhase = (elapsed - 260) * (isPhase2 ? 0.0068 : 0.0054);
      var targetX = cx + Math.sin(sweepPhase) * (width * 0.54);
      var targetY = height * 0.80;

      drawCleanLaser(ctx, leftEye.x, leftEye.y, targetX - 14, targetY, beamOuter, beamMid, 0.95 * globalFade);
      drawCleanLaser(ctx, rightEye.x, rightEye.y, targetX + 14, targetY, beamOuter, beamMid, 0.95 * globalFade);

      buildQuickArc(ctx, leftEye.x, leftEye.y, targetX - 14, targetY, 22, beamMid, 1.8, 0.85 * globalFade);
      buildQuickArc(ctx, rightEye.x, rightEye.y, targetX + 14, targetY, 22, beamMid, 1.8, 0.85 * globalFade);

      drawEyeFlare(ctx, targetX, targetY, 18, beamOuter, globalFade);
      addSparks(targetX, targetY, 2);
    }

    // 4) 轻量火花（纯矩形，零模糊）
    for (var si = sparks.length - 1; si >= 0; si--) {
      var sp = sparks[si];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        sparks.splice(si, 1);
        continue;
      }
      sp.x += sp.vx * step;
      sp.y += sp.vy * step;
      sp.vy += 0.35 * step;
      ctx.globalAlpha = (1 - sp.life / sp.maxLife) * globalFade;
      ctx.fillStyle = sp.color;
      ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    if (elapsed >= TOTAL_MS) {
      active = false;
      ctx.clearRect(0, 0, width, height);
      if (onDone) onDone();
      return;
    }

    rafId = canvas.requestAnimationFrame(frame);
  }

  rafId = canvas.requestAnimationFrame(frame);

  return function stop() {
    if (!active) return;
    active = false;
    if (rafId && canvas.cancelAnimationFrame) {
      canvas.cancelAnimationFrame(rafId);
    }
    try {
      ctx.clearRect(0, 0, width, height);
    } catch (e) {}
  };
}

module.exports = {
  shouldTriggerThunder: shouldTriggerThunder,
  playThunderCanvas: playThunderCanvas
};
