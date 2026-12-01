/*
 * 从当前小球状态计算速度、加速度和能量。
 * 不参与积分，只读取世界里已经算好的位置、速度和质量。
 */
var Metrics = (function () {
  var latest = {};
  var previous = {};

  function findBall(world, id) {
    if (id == null || !world || !world.balls) return null;
    for (var i = 0; i < world.balls.length; i++) {
      if (world.balls[i].id === id) return world.balls[i];
    }
    return null;
  }

  function gravityHeight(world, ball) {
    if (world.mode !== "bounce" && world.mode !== "fields") return 0;
    if (!(world.gravity > 0)) return 0;
    return Math.max(0, world.height - ball.y);
  }

  function attractPotential(world, ball) {
    if (world.mode !== "attract" || !(world.attraction > 0)) return 0;
    var dx = ball.x - world.centerX;
    var dy = ball.y - world.centerY;
    var dist = Math.hypot(dx, dy);
    var soft = Physics.SOFT_DISTANCE || 96;
    var scale = Physics.FIELD_SCALE || 0;
    if (soft <= 0 || scale <= 0) return 0;
    var strength = world.attraction * scale;
    return ball.mass * (strength / soft) * Math.atan(dist / soft);
  }

  function customFieldEnergyReliable(world, ball) {
    if (world.mode !== "fields" || !world.fields || !world.fields.length) return true;
    var minDistance = Forces.MIN_DISTANCE || 32;
    var scale = Forces.FORCE_SCALE || 0;
    var maxAccel = Forces.MAX_ACCEL;
    if (!(maxAccel > 0)) return false;
    for (var i = 0; i < world.fields.length; i++) {
      var field = world.fields[i];
      if (!(field.strength > 0) || !(field.radius > 0)) continue;
      var dx = field.x - ball.x;
      var dy = field.y - ball.y;
      var distSq = dx * dx + dy * dy;
      if (distSq > field.radius * field.radius) continue;
      if (distSq < 1e-8) return false;
      var dist = Math.sqrt(distSq);
      var used = dist < minDistance ? minDistance : dist;
      var uncapped = (field.strength * scale) / (used * used);
      if (!(uncapped <= maxAccel)) return false;
    }
    return true;
  }

  function customFieldPotential(world, ball) {
    if (world.mode !== "fields" || !world.fields) return 0;
    var total = 0;
    var minDistance = Forces.MIN_DISTANCE || 32;
    var scale = Forces.FORCE_SCALE || 0;
    for (var i = 0; i < world.fields.length; i++) {
      var field = world.fields[i];
      if (!(field.strength > 0) || !(field.radius > 0)) continue;
      var dist = Math.hypot(field.x - ball.x, field.y - ball.y);
      if (dist >= field.radius) continue;
      var coefficient = field.strength * scale;
      var limited = dist < minDistance ? minDistance : dist;
      var boundary = field.type === "repulsion"
        ? coefficient * (1 / limited - 1 / field.radius)
        : coefficient * (1 / field.radius - 1 / limited);
      if (dist >= minDistance) {
        total += ball.mass * boundary;
        continue;
      }
      var slope = coefficient / (minDistance * minDistance);
      var core = field.type === "repulsion"
        ? boundary - slope * (dist - minDistance)
        : boundary + slope * (dist - minDistance);
      total += ball.mass * core;
    }
    return total;
  }

  function measure(world, ball, dt, prev) {
    var speed = Math.hypot(ball.vx, ball.vy);
    var ax = 0;
    var ay = 0;
    if (prev && dt > 0) {
      ax = (ball.vx - prev.vx) / dt;
      ay = (ball.vy - prev.vy) / dt;
    }
    var kinetic = 0.5 * ball.mass * speed * speed;
    var energyApplicable = customFieldEnergyReliable(world, ball);
    var potential = null;
    var total = null;
    if (energyApplicable) {
      potential = ball.mass * world.gravity * gravityHeight(world, ball);
      potential += attractPotential(world, ball);
      potential += customFieldPotential(world, ball);
      if (!Number.isFinite(potential)) potential = 0;
      total = kinetic + potential;
    }
    return {
      id: ball.id,
      x: ball.x,
      y: ball.y,
      vx: ball.vx,
      vy: ball.vy,
      speed: speed,
      ax: ax,
      ay: ay,
      kinetic: kinetic,
      potential: potential,
      total: total,
      energyApplicable: energyApplicable,
      time: world.time
    };
  }

  function observe(world, dt) {
    var balls = world.balls || [];
    var next = {};
    for (var i = 0; i < balls.length; i++) {
      var ball = balls[i];
      if (ball.id == null) continue;
      latest[ball.id] = measure(world, ball, dt, previous[ball.id]);
      next[ball.id] = { vx: ball.vx, vy: ball.vy };
    }
    previous = next;
  }

  function selected(world) {
    var ball = findBall(world, world.selectedBallId);
    if (!ball) return null;
    return latest[ball.id] || measure(world, ball, 0, null);
  }

  function read(id) {
    return latest[id] || null;
  }

  return {
    observe: observe,
    selected: selected,
    findBall: findBall,
    read: read
  };
})();
