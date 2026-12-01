/*
 * 按模拟时间记录小球状态。
 * 列式存储 + 30 Hz 采样：60 秒、14 颗球约 1 MB，单球约 80 KB。
 * 记录本身不改变运动；物理仍以 120 Hz 推进，这里每 4 步取一个样本。
 */
var Recorder = (function () {
  var SAMPLE_HZ = 30;
  var STEPS_PER_SAMPLE = 4;
  var MAX_SECONDS = 180;
  var MAX_POINTS = 240000;
  var DIGITS = { 0: 1, 1: 10, 2: 100, 3: 1000 };

  var recording = false;
  var stepCount = 0;
  var sampleIndex = 0;
  var startedAt = 0;
  var columns = [];
  var byId = {};
  var summary = null;
  var meta = null;
  var notice = null;

  function isRecording() {
    return recording;
  }

  function elapsed(world) {
    if (!recording || !world) return 0;
    return Math.max(0, world.time - startedAt);
  }

  function round(value, digits) {
    if (!Number.isFinite(value)) return null;
    var scale = DIGITS[digits] || 1;
    return Math.round(value * scale) / scale;
  }

  function createColumn(id, start) {
    return {
      id: id,
      start: start,
      t: [],
      x: [],
      y: [],
      vx: [],
      vy: [],
      ax: [],
      ay: [],
      ke: [],
      pe: [],
      te: []
    };
  }

  function push(list, value, digits) {
    list.push(round(value, digits));
  }

  // 让列与全局采样序号对齐：中途加入的小球从自己的 start 开始，缺席的采样位补 null。
  function padColumn(column) {
    var expected = sampleIndex - column.start;
    while (column.t.length < expected) {
      column.t.push(null);
      column.x.push(null);
      column.y.push(null);
      column.vx.push(null);
      column.vy.push(null);
      column.ax.push(null);
      column.ay.push(null);
      column.ke.push(null);
      column.pe.push(null);
      column.te.push(null);
    }
  }

  function appendState(column, state) {
    padColumn(column);
    push(column.t, state.time - startedAt, 3);
    push(column.x, state.x, 2);
    push(column.y, state.y, 2);
    push(column.vx, state.vx, 2);
    push(column.vy, state.vy, 2);
    push(column.ax, state.ax, 1);
    push(column.ay, state.ay, 1);
    push(column.ke, state.kinetic, 2);
    push(column.pe, state.potential, 2);
    push(column.te, state.total, 2);
  }

  function pointCount() {
    var total = 0;
    for (var i = 0; i < columns.length; i++) total += columns[i].t.length;
    return total;
  }

  function start(world, context) {
    recording = true;
    stepCount = 0;
    sampleIndex = 0;
    startedAt = world.time;
    columns = [];
    byId = {};
    summary = null;
    notice = null;

    var balls = world.balls || [];
    var focusId = world.selectedBallId;
    if (focusId == null && balls.length) focusId = balls[0].id;
    meta = {
      mode: world.mode,
      caseId: (context && context.caseId) || null,
      caseNameKey: (context && context.caseNameKey) || null,
      focusObjectId: focusId == null ? null : focusId,
      params: {
        gravity: world.gravity,
        attraction: world.attraction,
        restitution: world.restitution,
        damping: world.damping,
        baseRadius: world.baseRadius,
        fieldCount: world.fields ? world.fields.length : 0
      }
    };
  }

  function capture(world) {
    if (!recording) return true;
    stepCount += 1;
    if (stepCount % STEPS_PER_SAMPLE !== 0) return true;

    var seconds = world.time - startedAt;
    if (seconds > MAX_SECONDS || pointCount() >= MAX_POINTS) {
      stop(world);
      notice = { key: "recorder.limit", vars: { seconds: MAX_SECONDS } };
      return false;
    }

    var balls = world.balls || [];
    for (var i = 0; i < balls.length; i++) {
      var ball = balls[i];
      if (ball.id == null) continue;
      var state = Metrics.read(ball.id);
      if (!state) continue;
      var column = byId[ball.id];
      if (!column) {
        column = createColumn(ball.id, sampleIndex);
        byId[ball.id] = column;
        columns.push(column);
      }
      appendState(column, state);
    }
    sampleIndex += 1;
    return true;
  }

  function valueAt(column, index, field) {
    var offset = index - column.start;
    if (offset < 0 || offset >= column.t.length) return undefined;
    return column[field][offset];
  }

  function energyAt(index, ids) {
    var total = 0;
    for (var i = 0; i < ids.length; i++) {
      var value = valueAt(byId[ids[i]], index, "te");
      if (!Number.isFinite(value)) return null;
      total += value;
    }
    return total;
  }

  // 首尾都存在的物体才参与能量变化，避免中途加入/移除的球把差值算坏。
  function energyChange() {
    if (!columns.length || sampleIndex < 2) return null;
    var first = 0;
    var last = sampleIndex - 1;
    var ids = [];
    for (var i = 0; i < columns.length; i++) {
      var column = columns[i];
      var hasFirst = valueAt(column, first, "te") !== undefined;
      var hasLast = valueAt(column, last, "te") !== undefined;
      if (hasFirst && hasLast) ids.push(column.id);
    }
    if (!ids.length) return null;
    var firstEnergy = energyAt(first, ids);
    var lastEnergy = energyAt(last, ids);
    if (firstEnergy == null || lastEnergy == null) return null;
    return lastEnergy - firstEnergy;
  }

  function buildSummary(duration) {
    var maxSpeed = 0;
    var speedSum = 0;
    var points = 0;
    var objects = 0;
    for (var i = 0; i < columns.length; i++) {
      var column = columns[i];
      if (column.t.length) objects += 1;
      for (var n = 0; n < column.t.length; n++) {
        var vx = column.vx[n];
        var vy = column.vy[n];
        if (!Number.isFinite(vx) || !Number.isFinite(vy)) continue;
        var speed = Math.hypot(vx, vy);
        points += 1;
        speedSum += speed;
        if (speed > maxSpeed) maxSpeed = speed;
      }
    }
    return {
      duration: duration,
      objectCount: objects,
      sampleCount: points,
      sampleRate: SAMPLE_HZ,
      maximumSpeed: maxSpeed,
      averageSpeed: points ? speedSum / points : 0,
      energyChange: energyChange()
    };
  }

  function stop(world) {
    if (!recording) return summary;
    var duration = Math.max(0, world.time - startedAt);
    recording = false;
    summary = buildSummary(duration);
    return summary;
  }

  function getSummary() {
    return summary;
  }

  function getMeta() {
    return meta;
  }

  function getNotice() {
    return notice;
  }

  function clearNotice() {
    notice = null;
  }

  function findColumn(id) {
    if (id == null) return null;
    return byId[id] || null;
  }

  // 已保存实验只保留焦点小球的位置与速度曲线：对比表和报告都只用这一条。
  function focusSeries() {
    if (!meta || meta.focusObjectId == null) return null;
    var column = findColumn(meta.focusObjectId);
    if (!column || column.t.length < 2) return null;
    return {
      t: column.t,
      x: column.x,
      y: column.y,
      vx: column.vx,
      vy: column.vy
    };
  }

  function payload() {
    var objects = [];
    for (var i = 0; i < columns.length; i++) {
      var column = columns[i];
      objects.push({
        id: column.id,
        t: column.t,
        x: column.x,
        y: column.y,
        vx: column.vx,
        vy: column.vy,
        ax: column.ax,
        ay: column.ay,
        ke: column.ke,
        pe: column.pe,
        te: column.te
      });
    }
    return {
      startedAt: startedAt,
      duration: summary ? summary.duration : 0,
      sampleRate: SAMPLE_HZ,
      sampleCount: pointCount(),
      summary: summary,
      meta: meta,
      objects: objects
    };
  }

  function csvCell(value) {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    if (value == null) return "";
    return String(value);
  }

  function exportCsv() {
    var header = ["time", "objectId", "x", "y", "vx", "vy", "ax", "ay", "kinetic", "potential", "total"];
    var lines = [header.join(",")];
    for (var i = 0; i < columns.length; i++) {
      var column = columns[i];
      for (var n = 0; n < column.t.length; n++) {
        lines.push([
          column.t[n],
          column.id,
          column.x[n],
          column.y[n],
          column.vx[n],
          column.vy[n],
          column.ax[n],
          column.ay[n],
          column.ke[n],
          column.pe[n],
          column.te[n]
        ].map(csvCell).join(","));
      }
    }
    var blob = new Blob([lines.join("\n")], { type: "text/csv" });
    var link = document.createElement("a");
    var url = URL.createObjectURL(blob);
    link.href = url;
    link.download = "physics-playground-recording.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return lines.join("\n");
  }

  function exportJson() {
    var data = payload();
    var blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    var link = document.createElement("a");
    var url = URL.createObjectURL(blob);
    link.href = url;
    link.download = "physics-playground-recording.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return data;
  }

  return {
    SAMPLE_HZ: SAMPLE_HZ,
    MAX_SECONDS: MAX_SECONDS,
    MAX_POINTS: MAX_POINTS,
    isRecording: isRecording,
    elapsed: elapsed,
    start: start,
    capture: capture,
    stop: stop,
    getSummary: getSummary,
    getMeta: getMeta,
    getNotice: getNotice,
    clearNotice: clearNotice,
    focusSeries: focusSeries,
    payload: payload,
    exportJson: exportJson,
    exportCsv: exportCsv
  };
})();
