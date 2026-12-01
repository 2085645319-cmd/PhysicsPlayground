/*
 * 自定义力场。只计算加速度，不绘制、不处理碰撞。
 * 加速度 = 强度 / 距离²，距离过近时使用下限，并限制最大加速度。
 */
var Forces = (function () {
  var MIN_DISTANCE = 32;
  var FORCE_SCALE = 85000;
  var MAX_ACCEL = 3500;
  var MAX_FIELDS = 24;
  var PICK_RADIUS = 18;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function ensure(world) {
    if (!world.fields) world.fields = [];
    if (world.selectedField == null) world.selectedField = -1;
    if (world.fieldStrength == null) world.fieldStrength = 100;
    if (world.fieldRadius == null) world.fieldRadius = 180;
  }

  function createField(x, y, type, strength, radius) {
    return {
      x: x,
      y: y,
      type: type === "repulsion" ? "repulsion" : "attraction",
      strength: clamp(Number(strength) || 0, 0, 200),
      radius: clamp(Number(radius) || 50, 50, 400)
    };
  }

  function clear(world) {
    ensure(world);
    world.fields = [];
    world.selectedField = -1;
    world.fieldStrength = 100;
    world.fieldRadius = 180;
  }

  function contain(world) {
    ensure(world);
    var fields = world.fields;
    for (var i = 0; i < fields.length; i++) {
      fields[i].x = clamp(fields[i].x, 0, world.width);
      fields[i].y = clamp(fields[i].y, 0, world.height);
    }
    if (world.selectedField >= fields.length) world.selectedField = fields.length - 1;
  }

  function fieldAtPoint(world, x, y) {
    ensure(world);
    var fields = world.fields;
    var best = -1;
    var bestDist = PICK_RADIUS * PICK_RADIUS;
    for (var i = 0; i < fields.length; i++) {
      var dx = x - fields[i].x;
      var dy = y - fields[i].y;
      var distSq = dx * dx + dy * dy;
      if (distSq <= bestDist) {
        best = i;
        bestDist = distSq;
      }
    }
    return best;
  }

  function selectField(world, index) {
    ensure(world);
    if (index < 0 || index >= world.fields.length) {
      world.selectedField = -1;
      return null;
    }
    world.selectedField = index;
    world.fieldStrength = world.fields[index].strength;
    world.fieldRadius = world.fields[index].radius;
    return world.fields[index];
  }

  function addField(world, x, y, type) {
    ensure(world);
    if (world.fields.length >= MAX_FIELDS) return false;
    var field = createField(x, y, type, world.fieldStrength, world.fieldRadius);
    field.x = clamp(field.x, 0, world.width);
    field.y = clamp(field.y, 0, world.height);
    world.fields.push(field);
    world.selectedField = world.fields.length - 1;
    return true;
  }

  function deleteSelected(world) {
    ensure(world);
    var index = world.selectedField;
    if (index < 0 || index >= world.fields.length) return false;
    world.fields.splice(index, 1);
    if (!world.fields.length) {
      world.selectedField = -1;
      return true;
    }
    world.selectedField = Math.min(index, world.fields.length - 1);
    world.fieldStrength = world.fields[world.selectedField].strength;
    world.fieldRadius = world.fields[world.selectedField].radius;
    return true;
  }

  function setSelectedParams(world, strength, radius) {
    ensure(world);
    world.fieldStrength = clamp(Number(strength) || 0, 0, 200);
    world.fieldRadius = clamp(Number(radius) || 50, 50, 400);
    var field = world.fields[world.selectedField];
    if (!field) return;
    field.strength = world.fieldStrength;
    field.radius = world.fieldRadius;
  }

  function apply(world, ball, dt) {
    if (world.mode !== "fields" || !world.fields || dt <= 0) return;
    var fields = world.fields;
    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      if (field.strength <= 0) continue;
      var dx = field.x - ball.x;
      var dy = field.y - ball.y;
      var distSq = dx * dx + dy * dy;
      var reach = field.radius * field.radius;
      if (distSq > reach || distSq < 1e-8) continue;
      var dist = Math.sqrt(distSq);
      var used = dist < MIN_DISTANCE ? MIN_DISTANCE : dist;
      var accel = (field.strength * FORCE_SCALE) / (used * used);
      if (accel > MAX_ACCEL) accel = MAX_ACCEL;
      if (!Number.isFinite(accel)) continue;
      var sign = field.type === "repulsion" ? -1 : 1;
      var scale = (sign * accel * dt) / dist;
      ball.vx += dx * scale;
      ball.vy += dy * scale;
    }
  }

  return {
    MIN_DISTANCE: MIN_DISTANCE,
    MAX_ACCEL: MAX_ACCEL,
    FORCE_SCALE: FORCE_SCALE,
    clear: clear,
    contain: contain,
    fieldAtPoint: fieldAtPoint,
    selectField: selectField,
    addField: addField,
    deleteSelected: deleteSelected,
    setSelectedParams: setSelectedParams,
    apply: apply
  };
})();
