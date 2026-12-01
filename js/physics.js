/*
 * 二维小球物理。
 * 固定时间步长由外部动画循环传入；本文件只负责状态与力学，不接触画布。
 */
var Physics = (function () {
  var MAX_BALLS = 40;
  var MAX_SPEED = 2200;
  var SOFT_DISTANCE = 96;
  var FIELD_SCALE = 560000;
  var SLOP = 0.8;
  var CORRECTION = 0.75;
  var SOLVER_ITERATIONS = 5;

  var COLORS = [
    { r: 94, g: 234, b: 212 },
    { r: 125, g: 211, b: 252 },
    { r: 165, g: 180, b: 252 },
    { r: 244, g: 180, b: 255 },
    { r: 253, g: 164, b: 175 },
    { r: 253, g: 186, b: 116 },
    { r: 134, g: 239, b: 172 },
    { r: 253, g: 224, b: 138 }
  ];

  var PRESETS = {
    bounce: {
      gravity: 1100,
      attraction: 0,
      restitution: 0.9,
      damping: 0.012,
      radius: 18,
      count: 14,
      trail: true,
      trailLength: 26,
      seed: 101,
      pattern: "fall"
    },
    zero: {
      gravity: 0,
      attraction: 0,
      restitution: 0.96,
      damping: 0.008,
      radius: 16,
      count: 16,
      trail: true,
      trailLength: 36,
      seed: 202,
      pattern: "drift"
    },
    attract: {
      gravity: 0,
      attraction: 42,
      restitution: 0.86,
      damping: 0.006,
      radius: 13,
      count: 12,
      trail: true,
      trailLength: 64,
      seed: 303,
      pattern: "orbit"
    },
    fields: {
      gravity: 700,
      attraction: 0,
      restitution: 0.9,
      damping: 0.012,
      radius: 16,
      count: 12,
      trail: true,
      trailLength: 28,
      seed: 404,
      pattern: "fall"
    }
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function massFromRadius(radius) {
    return Math.max(0.25, Math.PI * radius * radius * 0.01);
  }

  function mulberry32(seed) {
    var value = seed >>> 0;
    return function () {
      value |= 0;
      value = (value + 0x6d2b79f5) | 0;
      var t = Math.imul(value ^ (value >>> 15), 1 | value);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createWorld() {
    return {
      balls: [],
      mode: "bounce",
      gravity: PRESETS.bounce.gravity,
      attraction: 0,
      restitution: PRESETS.bounce.restitution,
      damping: PRESETS.bounce.damping,
      baseRadius: PRESETS.bounce.radius,
      targetCount: PRESETS.bounce.count,
      trailEnabled: true,
      trailLength: PRESETS.bounce.trailLength,
      width: 960,
      height: 640,
      centerX: 480,
      centerY: 320,
      time: 0,
      running: true,
      colorCursor: 0,
      fields: [],
      selectedField: -1,
      fieldStrength: 100,
      fieldRadius: 180,
      nextBallId: 1,
      selectedBallId: null
    };
  }

  function createBall(x, y, vx, vy, radius, color) {
    return {
      x: x,
      y: y,
      vx: vx,
      vy: vy,
      radius: radius,
      mass: massFromRadius(radius),
      color: color,
      trail: []
    };
  }

  function fitRadius(world, radius) {
    var limit = Math.max(4, Math.min(world.width, world.height) / 2 - 2);
    return clamp(radius, 4, limit);
  }

  function clampInside(world, ball) {
    ball.radius = fitRadius(world, ball.radius);
    ball.mass = massFromRadius(ball.radius);
    var maxX = Math.max(ball.radius, world.width - ball.radius);
    var maxY = Math.max(ball.radius, world.height - ball.radius);
    ball.x = clamp(ball.x, ball.radius, maxX);
    ball.y = clamp(ball.y, ball.radius, maxY);
  }

  function overlaps(world, x, y, radius, ignore) {
    var balls = world.balls;
    for (var i = 0; i < balls.length; i++) {
      var other = balls[i];
      if (other === ignore) continue;
      var dx = x - other.x;
      var dy = y - other.y;
      var minDist = radius + other.radius + 1;
      if (dx * dx + dy * dy < minDist * minDist) return true;
    }
    return false;
  }

  function findSpot(world, radius, rand, region) {
    var pad = radius + 1;
    var yMin = pad;
    var yMax = Math.max(pad, world.height - pad);
    if (region === "top") {
      yMax = Math.max(pad + 8, Math.min(yMax, world.height * 0.62));
    }
    var xSpan = Math.max(1, world.width - pad * 2);
    var ySpan = Math.max(1, yMax - yMin);
    var fallback = {
      x: pad + rand() * xSpan,
      y: yMin + rand() * ySpan
    };
    for (var attempt = 0; attempt < 48; attempt++) {
      var x = pad + rand() * xSpan;
      var y = yMin + rand() * ySpan;
      if (!overlaps(world, x, y, radius, null)) return { x: x, y: y };
    }
    return fallback;
  }

  function fieldAccel(attraction, distSq) {
    var accel = (attraction * FIELD_SCALE) / (distSq + SOFT_DISTANCE * SOFT_DISTANCE);
    return Math.min(accel, 4500);
  }

  function velocityFor(world, x, y, rand, pattern) {
    if (pattern === "orbit") {
      var dx = x - world.centerX;
      var dy = y - world.centerY;
      var dist = Math.hypot(dx, dy) || 1;
      var tx = -dy / dist;
      var ty = dx / dist;
      var speed = Math.sqrt(fieldAccel(world.attraction, dist * dist) * dist);
      var scale = 0.94 + rand() * 0.1;
      return { vx: tx * speed * scale, vy: ty * speed * scale };
    }
    if (pattern === "drift") {
      var aimX = world.centerX + (rand() - 0.5) * 120 - x;
      var aimY = world.centerY + (rand() - 0.5) * 120 - y;
      var aim = Math.hypot(aimX, aimY) || 1;
      var driftSpeed = 90 + rand() * 170;
      return { vx: (aimX / aim) * driftSpeed, vy: (aimY / aim) * driftSpeed };
    }
    return {
      vx: (rand() - 0.5) * 320,
      vy: (rand() - 0.35) * 90
    };
  }

  function pushBall(world, x, y, vx, vy, radius) {
    var color = COLORS[world.colorCursor % COLORS.length];
    world.colorCursor += 1;
    var ball = createBall(x, y, vx, vy, radius, color);
    if (!world.nextBallId) world.nextBallId = 1;
    ball.id = world.nextBallId;
    world.nextBallId += 1;
    clampInside(world, ball);
    world.balls.push(ball);
    return ball;
  }

  function separatePair(a, b) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var distSq = dx * dx + dy * dy;
    var minDist = a.radius + b.radius;
    if (distSq >= minDist * minDist || minDist <= 0) return;
    var dist = Math.sqrt(distSq);
    var nx = 1;
    var ny = 0;
    if (dist > 1e-6) {
      nx = dx / dist;
      ny = dy / dist;
    } else {
      dist = 1e-6;
    }
    var overlap = minDist - dist;
    var invA = 1 / a.mass;
    var invB = 1 / b.mass;
    var scalar = Math.min(overlap, 28) / (invA + invB);
    a.x -= nx * scalar * invA;
    a.y -= ny * scalar * invA;
    b.x += nx * scalar * invB;
    b.y += ny * scalar * invB;
  }

  function separatePositions(world, iterations) {
    var balls = world.balls;
    var passes = iterations || 8;
    for (var n = 0; n < passes; n++) {
      for (var i = 0; i < balls.length; i++) clampInside(world, balls[i]);
      for (var a = 0; a < balls.length; a++) {
        for (var b = a + 1; b < balls.length; b++) separatePair(balls[a], balls[b]);
      }
    }
    for (var j = 0; j < balls.length; j++) clampInside(world, balls[j]);
  }

  function spawnOrbit(world, total, rand) {
    var radius = fitRadius(world, world.baseRadius);
    var margin = radius + 18;
    var maxRing = Math.min(world.centerX, world.centerY) - margin;
    var gap = radius * 2 + 16;
    var dists = [];
    var cursor = maxRing;
    while (dists.length < 3 && cursor > radius + 24) {
      dists.push(cursor);
      cursor -= gap;
    }
    if (!dists.length) dists.push(Math.max(radius + 4, maxRing));

    var counts = [];
    var base = Math.floor(total / dists.length);
    var extra = total % dists.length;
    var ring;
    for (ring = 0; ring < dists.length; ring++) counts.push(base + (ring < extra ? 1 : 0));

    var phase = rand() * Math.PI * 2;
    for (ring = 0; ring < dists.length; ring++) {
      var ringCount = counts[ring];
      var dist = dists[ring];
      for (var k = 0; k < ringCount; k++) {
        var angle = phase + ring * 0.55 + (k / ringCount) * Math.PI * 2;
        var x = world.centerX + Math.cos(angle) * dist;
        var y = world.centerY + Math.sin(angle) * dist;
        var dx = x - world.centerX;
        var dy = y - world.centerY;
        var len = Math.hypot(dx, dy) || 1;
        var speed = Math.sqrt(fieldAccel(world.attraction, len * len) * len);
        pushBall(world, x, y, (-dy / len) * speed, (dx / len) * speed, radius);
      }
    }
  }

  function spawnPattern(world, count, rand, pattern) {
    world.balls = [];
    world.colorCursor = 0;
    var total = clamp(count, 0, MAX_BALLS);
    if (pattern === "orbit") {
      spawnOrbit(world, total, rand);
      world.targetCount = world.balls.length;
      return;
    }
    for (var i = 0; i < total; i++) {
      var radius = fitRadius(world, world.baseRadius);
      var spot = findSpot(world, radius, rand, pattern === "fall" ? "top" : "full");
      var velocity = velocityFor(world, spot.x, spot.y, rand, pattern);
      pushBall(world, spot.x, spot.y, velocity.vx, velocity.vy, radius);
    }
    separatePositions(world, 8);
    world.targetCount = world.balls.length;
  }

  function patternFor(mode) {
    return (PRESETS[mode] || PRESETS.bounce).pattern;
  }

  function applyPreset(world, mode) {
    var preset = PRESETS[mode] || PRESETS.bounce;
    world.mode = preset === PRESETS[mode] ? mode : "bounce";
    world.gravity = world.mode === "bounce" || world.mode === "fields" ? preset.gravity : 0;
    world.attraction = world.mode === "attract" ? preset.attraction : 0;
    if (typeof Forces !== "undefined") Forces.clear(world);
    world.restitution = preset.restitution;
    world.damping = preset.damping;
    world.baseRadius = preset.radius;
    world.trailEnabled = preset.trail;
    world.trailLength = preset.trailLength;
    world.time = 0;
    world.targetCount = preset.count;
    spawnPattern(world, preset.count, mulberry32(preset.seed), preset.pattern);
  }

  function resize(world, width, height) {
    world.width = Math.max(1, width);
    world.height = Math.max(1, height);
    world.centerX = world.width / 2;
    world.centerY = world.height / 2;
    if (typeof Forces !== "undefined") Forces.contain(world);
    separatePositions(world, 4);
  }

  function setParams(world, params) {
    if (!params) return;
    if ((world.mode === "bounce" || world.mode === "fields") && params.gravity != null) {
      world.gravity = clamp(Number(params.gravity) || 0, 0, 2500);
    }
    if (world.mode === "attract" && params.attraction != null) {
      world.attraction = clamp(Number(params.attraction) || 0, 0, 100);
    }
    if (world.mode === "zero") {
      world.gravity = 0;
      world.attraction = 0;
    }
    if (params.restitution != null) {
      world.restitution = clamp(Number(params.restitution) || 0, 0, 1);
    }
    if (params.damping != null) {
      world.damping = clamp(Number(params.damping) || 0, 0, 1);
    }
    if (params.trailLength != null) {
      world.trailLength = clamp(params.trailLength | 0, 8, 90);
      trimTrails(world);
    }
    if (params.baseRadius != null) {
      var nextRadius = clamp(Number(params.baseRadius) || world.baseRadius, 8, 34);
      if (nextRadius !== world.baseRadius) {
        world.baseRadius = nextRadius;
        applyBaseRadius(world);
      }
    }
  }

  function applyBaseRadius(world) {
    var radius = fitRadius(world, world.baseRadius);
    for (var i = 0; i < world.balls.length; i++) {
      world.balls[i].radius = radius;
      world.balls[i].mass = massFromRadius(radius);
    }
    separatePositions(world, 10);
  }

  function setCount(world, count, rand) {
    var target = clamp(count | 0, 0, MAX_BALLS);
    world.targetCount = target;
    while (world.balls.length > target) world.balls.pop();
    var random = rand || Math.random;
    while (world.balls.length < target) {
      var radius = fitRadius(world, world.baseRadius);
      var spot = findSpot(world, radius, random, world.mode === "bounce" ? "top" : "full");
      var velocity = velocityFor(world, spot.x, spot.y, random, patternFor(world.mode));
      pushBall(world, spot.x, spot.y, velocity.vx, velocity.vy, radius);
    }
  }

  function addBall(world, x, y, rand) {
    if (world.balls.length >= MAX_BALLS) return false;
    var random = rand || Math.random;
    var radius = fitRadius(world, world.baseRadius);
    var posX = x;
    var posY = y;
    if (posX == null || posY == null) {
      var spot = findSpot(world, radius, random, world.mode === "bounce" ? "top" : "full");
      posX = spot.x;
      posY = spot.y;
    }
    var velocity = velocityFor(world, posX, posY, random, patternFor(world.mode));
    pushBall(world, posX, posY, velocity.vx, velocity.vy, radius);
    world.targetCount = world.balls.length;
    return true;
  }

  function ballAtPoint(world, x, y) {
    var balls = world.balls;
    for (var i = balls.length - 1; i >= 0; i--) {
      var ball = balls[i];
      var dx = x - ball.x;
      var dy = y - ball.y;
      if (dx * dx + dy * dy <= ball.radius * ball.radius) return ball;
    }
    return null;
  }

  function clearBalls(world) {
    world.balls = [];
    world.targetCount = 0;
  }

  function randomize(world) {
    var preset = PRESETS[world.mode] || PRESETS.bounce;
    var count = world.targetCount > 0 ? world.targetCount : preset.count;
    spawnPattern(world, count, Math.random, preset.pattern);
  }

  function limitSpeed(ball) {
    var speed = Math.hypot(ball.vx, ball.vy);
    if (speed > MAX_SPEED) {
      var scale = MAX_SPEED / speed;
      ball.vx *= scale;
      ball.vy *= scale;
    }
  }

  function sanitize(world, ball) {
    if (
      Number.isFinite(ball.x) &&
      Number.isFinite(ball.y) &&
      Number.isFinite(ball.vx) &&
      Number.isFinite(ball.vy)
    ) {
      return;
    }
    ball.x = world.centerX;
    ball.y = world.centerY;
    ball.vx = 0;
    ball.vy = 0;
    ball.trail = [];
  }

  function integrate(world, dt) {
    var drag = Math.exp(-world.damping * 2.2 * dt);
    var balls = world.balls;
    for (var i = 0; i < balls.length; i++) {
      var ball = balls[i];
      if (world.mode === "bounce" || world.mode === "fields") ball.vy += world.gravity * dt;
      if (world.mode === "fields" && typeof Forces !== "undefined") Forces.apply(world, ball, dt);
      if (world.mode === "attract" && world.attraction > 0) {
        var dx = world.centerX - ball.x;
        var dy = world.centerY - ball.y;
        var distSq = dx * dx + dy * dy;
        var dist = Math.sqrt(distSq) || 1;
        var accel = fieldAccel(world.attraction, distSq);
        ball.vx += (dx / dist) * accel * dt;
        ball.vy += (dy / dist) * accel * dt;
      }
      ball.vx *= drag;
      ball.vy *= drag;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
    }
  }

  function resolveBoundary(world, ball, bounce) {
    var e = bounce ? world.restitution : 0;
    var collided = false;
    if (ball.x < ball.radius) {
      ball.x = ball.radius;
      if (bounce && ball.vx < 0) ball.vx = -ball.vx * e;
      collided = true;
    } else if (ball.x > world.width - ball.radius) {
      ball.x = world.width - ball.radius;
      if (bounce && ball.vx > 0) ball.vx = -ball.vx * e;
      collided = true;
    }
    if (ball.y < ball.radius) {
      ball.y = ball.radius;
      if (bounce && ball.vy < 0) ball.vy = -ball.vy * e;
      collided = true;
    } else if (ball.y > world.height - ball.radius) {
      ball.y = world.height - ball.radius;
      if (bounce && ball.vy > 0) ball.vy = -ball.vy * e;
      collided = true;
    }
    if (
      bounce &&
      (world.mode === "bounce" || world.mode === "fields") &&
      world.gravity > 0 &&
      ball.y >= world.height - ball.radius - 0.6 &&
      Math.abs(ball.vy) < 16
    ) {
      ball.vy = 0;
      ball.y = world.height - ball.radius;
    }
    return collided;
  }

  function resolveCollision(world, a, b, bounce) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var distSq = dx * dx + dy * dy;
    var minDist = a.radius + b.radius;
    if (distSq >= minDist * minDist || minDist <= 0) return false;
    var dist = Math.sqrt(distSq);
    var nx = 1;
    var ny = 0;
    if (dist > 1e-6) {
      nx = dx / dist;
      ny = dy / dist;
    } else {
      dist = 1e-6;
    }
    var overlap = minDist - dist;
    var invA = 1 / a.mass;
    var invB = 1 / b.mass;
    var invSum = invA + invB;
    if (overlap > SLOP) {
      var correction = (Math.min(overlap - SLOP, 36) / invSum) * CORRECTION;
      a.x -= nx * correction * invA;
      a.y -= ny * correction * invA;
      b.x += nx * correction * invB;
      b.y += ny * correction * invB;
    }
    if (!bounce) return true;
    var relVel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (relVel >= 0) return true;
    var impulse = (-(1 + world.restitution) * relVel) / invSum;
    a.vx -= impulse * nx * invA;
    a.vy -= impulse * ny * invA;
    b.vx += impulse * nx * invB;
    b.vy += impulse * ny * invB;
    return true;
  }

  function solveContacts(world) {
    var balls = world.balls;
    for (var pass = 0; pass < SOLVER_ITERATIONS; pass++) {
      for (var i = 0; i < balls.length; i++) resolveBoundary(world, balls[i], true);
      for (var a = 0; a < balls.length; a++) {
        for (var b = a + 1; b < balls.length; b++) resolveCollision(world, balls[a], balls[b], true);
      }
    }
  }

  function step(world, dt) {
    if (!world.running || dt <= 0) return;
    var stepDt = Math.min(dt, 1 / 30);
    integrate(world, stepDt);
    solveContacts(world);
    var balls = world.balls;
    for (var i = 0; i < balls.length; i++) {
      limitSpeed(balls[i]);
      sanitize(world, balls[i]);
      resolveBoundary(world, balls[i], false);
    }
    world.time += stepDt;
  }

  function trimTrails(world) {
    var limit = world.trailLength;
    for (var i = 0; i < world.balls.length; i++) {
      var trail = world.balls[i].trail;
      if (trail.length > limit) trail.splice(0, trail.length - limit);
    }
  }

  function sampleTrails(world) {
    if (!world.trailEnabled || !world.running) return;
    var life = Math.max(0.45, world.trailLength / 48);
    var balls = world.balls;
    for (var i = 0; i < balls.length; i++) {
      var ball = balls[i];
      var trail = ball.trail;
      var kept = 0;
      for (var p = 0; p < trail.length; p++) {
        if (world.time - trail[p].t <= life) {
          trail[kept] = trail[p];
          kept += 1;
        }
      }
      trail.length = kept;
      var last = trail[trail.length - 1];
      if (last) {
        var dx = ball.x - last.x;
        var dy = ball.y - last.y;
        if (dx * dx + dy * dy < 0.64) continue;
      }
      trail.push({ x: ball.x, y: ball.y, t: world.time });
      if (trail.length > world.trailLength) trail.splice(0, trail.length - world.trailLength);
    }
  }

  function clearTrails(world) {
    for (var i = 0; i < world.balls.length; i++) world.balls[i].trail = [];
  }

  function setTrailEnabled(world, enabled) {
    world.trailEnabled = !!enabled;
    if (!world.trailEnabled) clearTrails(world);
  }

  return {
    MAX_BALLS: MAX_BALLS,
    PRESETS: PRESETS,
    FIELD_SCALE: FIELD_SCALE,
    SOFT_DISTANCE: SOFT_DISTANCE,
    createWorld: createWorld,
    resize: resize,
    step: step,
    setParams: setParams,
    setCount: setCount,
    addBall: addBall,
    ballAtPoint: ballAtPoint,
    clearBalls: clearBalls,
    randomize: randomize,
    applyPreset: applyPreset,
    sampleTrails: sampleTrails,
    clearTrails: clearTrails,
    setTrailEnabled: setTrailEnabled
  };
})();
