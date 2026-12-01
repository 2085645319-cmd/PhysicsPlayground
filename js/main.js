/*
 * 动画循环、窗口适配，以及界面操作与物理世界之间的连接。
 */
(function () {
  var canvas = document.getElementById("sim-canvas");
  var stage = document.getElementById("stage");
  var ctx = canvas.getContext("2d", { alpha: false });
  var world = Physics.createWorld();
  Staging.bind(world);
  I18n.init();
  var ui = null;
  var accumulator = 0;
  var lastTime = 0;
  var fps = 60;
  var fpsSamples = [];
  var started = false;
  var resizeQueued = false;
  var viewWidth = 0;
  var viewHeight = 0;
  var viewDpr = 0;
  var FIXED_DT = 1 / 120;
  var MAX_FRAME = 0.1;
  var MAX_STEPS = 6;

  function syncView() {
    var rect = stage.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var width = Math.floor(rect.width);
    var height = Math.floor(rect.height);
    if (width < 2 || height < 2) return;
    if (width === viewWidth && height === viewHeight && dpr === viewDpr) return;
    viewWidth = width;
    viewHeight = height;
    viewDpr = dpr;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Physics.resize(world, width, height);
    Staging.layout(world);
    if (started) Renderer.draw(ctx, world);
  }

  function queueResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(function () {
      resizeQueued = false;
      syncView();
    });
  }

  function updateFps(now) {
    fpsSamples.push(now);
    var horizon = now - 600;
    while (fpsSamples.length > 2 && fpsSamples[0] < horizon) fpsSamples.shift();
    var elapsed = fpsSamples[fpsSamples.length - 1] - fpsSamples[0];
    if (fpsSamples.length >= 8 && elapsed >= 120) {
      fps = ((fpsSamples.length - 1) * 1000) / elapsed;
    }
  }

  function bootScene() {
    Physics.applyPreset(world, "bounce");
    if (world.balls.length) world.selectedBallId = world.balls[0].id;
    ui.sync(world);
  }

  ui = UI.mount({
    onMode: function (mode) {
      var wasRunning = world.running;
      if (Recorder.isRecording()) Recorder.stop(world);
      Cases.deactivate();
      Staging.clear(world);
      Physics.applyPreset(world, mode);
      world.running = wasRunning;
      world.selectedBallId = null;
      Chart.clear();
      accumulator = 0;
      ui.sync(world);
    },
    onParams: function (params) {
      Physics.setParams(world, params);
      Staging.syncRadius(world);
    },
    onCount: function (count) {
      Physics.setCount(world, count, Math.random);
      ui.sync(world);
    },
    onTrail: function (enabled) {
      Physics.setTrailEnabled(world, enabled);
      ui.sync(world);
    },
    onAdd: function () {
      if (!Staging.stage(world, Math.random)) return;
      ui.sync(world);
    },
    onRandom: function () {
      if (Recorder.isRecording()) Recorder.stop(world);
      Cases.deactivate();
      Staging.clear(world);
      Physics.randomize(world);
      world.selectedBallId = null;
      Chart.clear();
      ui.sync(world);
    },
    onToggleRun: function () {
      world.running = !world.running;
      accumulator = 0;
      ui.setStatus(world);
    },
    onReset: function () {
      var wasRunning = world.running;
      if (Recorder.isRecording()) Recorder.stop(world);
      var caseId = Cases.active();
      if (caseId) {
        var restored = Cases.apply(world, caseId);
        world.running = wasRunning;
        world.selectedBallId = restored ? restored.selectedId : null;
        Chart.clear();
        if (restored) ui.setChartChannel(restored.chart);
      } else {
        Staging.clear(world);
        Physics.applyPreset(world, world.mode);
        world.running = wasRunning;
        world.selectedBallId = null;
        Chart.clear();
      }
      accumulator = 0;
      ui.sync(world);
    },
    onClear: function () {
      if (Recorder.isRecording()) Recorder.stop(world);
      Staging.clear(world);
      Physics.clearBalls(world);
      world.selectedBallId = null;
      Chart.clear();
      ui.sync(world);
      ui.setRecorder(world);
    },
    onFieldParams: function (strength, radius) {
      Forces.setSelectedParams(world, strength, radius);
    },
    onDeleteField: function () {
      if (!Forces.deleteSelected(world)) return;
      ui.sync(world);
    },
    onToggleRecord: function () {
      if (Recorder.isRecording()) {
        Recorder.stop(world);
      } else {
        var caseId = Cases.active();
        var item = caseId ? Cases.find(caseId) : null;
        Recorder.start(world, {
          caseId: caseId,
          caseNameKey: item ? item.nameKey : null
        });
      }
      ui.setRecorder(world);
    },
    onExport: function () {
      Recorder.exportJson();
    },
    onExportCsv: function () {
      Recorder.exportCsv();
    },
    onChartChannel: function (channel) {
      Chart.setChannel(channel);
      Chart.draw(!!Metrics.findBall(world, world.selectedBallId));
    },
    onLoadCase: function (id) {
      if (Recorder.isRecording()) Recorder.stop(world);
      var result = Cases.apply(world, id);
      if (!result) return;
      world.running = true;
      world.selectedBallId = result.selectedId;
      Chart.clear();
      ui.setChartChannel(result.chart);
      accumulator = 0;
      ui.sync(world);
      ui.setRecorder(world);
    },
    onRestoreCase: function () {
      var id = Cases.active();
      if (!id) return;
      if (Recorder.isRecording()) Recorder.stop(world);
      var result = Cases.apply(world, id);
      if (!result) return;
      world.selectedBallId = result.selectedId;
      Chart.clear();
      ui.setChartChannel(result.chart);
      accumulator = 0;
      ui.sync(world);
      ui.setRecorder(world);
    }
  });

  I18n.onChange(function () {
    ui.sync(world);
    ui.setMonitor(world);
    ui.setRecorder(world);
    ui.setBallState(world);
    Chart.draw(!!Metrics.findBall(world, world.selectedBallId));
    Compare.refresh();
    Report.refresh();
  });

  Chart.mount(document.getElementById("chart-canvas"));
  Compare.mount({
    getWorld: function () { return world; }
  });
  Report.mount({
    getWorld: function () { return world; }
  });

  canvas.addEventListener("pointerdown", function (event) {
    var rect = canvas.getBoundingClientRect();
    var x = event.clientX - rect.left;
    var y = event.clientY - rect.top;
    var ready = Staging.hit(x, y);
    if (ready) {
      Staging.release(world, ready);
      Chart.clear();
      ui.sync(world);
      return;
    }
    if (world.mode === "fields") {
      var index = Forces.fieldAtPoint(world, x, y);
      if (index >= 0) {
        Forces.selectField(world, index);
        ui.sync(world);
        return;
      }
    }
    var ball = Physics.ballAtPoint(world, x, y);
    if (ball) {
      world.selectedBallId = ball.id;
      Chart.clear();
      return;
    }
    if (world.mode === "fields") {
      Forces.addField(world, x, y, event.shiftKey ? "repulsion" : "attraction");
      ui.sync(world);
      return;
    }
    if (!Staging.stage(world, Math.random)) return;
    ui.sync(world);
  });

  function frame(now) {
    if (!started) {
      started = true;
      lastTime = now;
    }
    var frameDt = (now - lastTime) / 1000;
    lastTime = now;
    if (frameDt < 0) frameDt = 0;
    updateFps(now);

    if (world.running) {
      accumulator += Math.min(frameDt, MAX_FRAME);
      var steps = 0;
      while (accumulator >= FIXED_DT && steps < MAX_STEPS) {
        Physics.step(world, FIXED_DT);
        Metrics.observe(world, FIXED_DT);
        Recorder.capture(world);
        Chart.push(Metrics.read(world.selectedBallId));
        accumulator -= FIXED_DT;
        steps += 1;
      }
      if (steps === MAX_STEPS) accumulator = 0;
      Physics.sampleTrails(world);
    } else {
      accumulator = 0;
    }

    if (!Metrics.findBall(world, world.selectedBallId)) world.selectedBallId = null;
    var selectedState = Metrics.selected(world);
    Renderer.draw(ctx, world);
    ui.setHud(world, fps);
    ui.setBallState(world);
    ui.setMonitor(world);
    ui.setRecorder(world);
    Chart.draw(!!selectedState);
  }

  function onFrame(now) {
    try {
      frame(now);
    } catch (error) {
      console.error(error);
    }
    requestAnimationFrame(onFrame);
  }

  syncView();
  bootScene();
  if (typeof ResizeObserver === "function") {
    var observer = new ResizeObserver(queueResize);
    observer.observe(stage);
  }
  window.addEventListener("resize", queueResize);
  requestAnimationFrame(onFrame);
})();
