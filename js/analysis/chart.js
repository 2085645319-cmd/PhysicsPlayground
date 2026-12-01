/*
 * 用 Canvas 绘制选中小球的实时曲线，不使用第三方图表库。
 */
var Chart = (function () {
  var canvas = null;
  var ctx = null;
  var channel = "speed";
  var points = [];
  var limit = 960;

  var channels = {
    x: { unit: "px", read: function (p) { return p.x; } },
    y: { unit: "px", read: function (p) { return p.y; } },
    speed: { unit: "px/s", read: function (p) { return p.speed; } },
    vx: { unit: "px/s", read: function (p) { return p.vx; } },
    vy: { unit: "px/s", read: function (p) { return p.vy; } },
    kinetic: { unit: "", read: function (p) { return p.kinetic; } },
    potential: { unit: "", read: function (p) { return p.potential; } },
    total: { unit: "", read: function (p) { return p.total; } }
  };

  function mount(node) {
    canvas = node;
    ctx = canvas.getContext("2d");
  }

  function setChannel(name) {
    if (channels[name]) channel = name;
  }

  function currentChannel() {
    return channel;
  }

  function clear() {
    points = [];
  }

  function push(snapshot) {
    if (!snapshot) return;
    var last = points[points.length - 1];
    if (last && last.time === snapshot.time) return;
    points.push(snapshot);
    if (points.length > limit) points.splice(0, points.length - limit);
  }

  function resize() {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var width = Math.max(1, Math.floor(rect.width));
    var height = Math.max(1, Math.floor(rect.height));
    var nextWidth = Math.floor(width * dpr);
    var nextHeight = Math.floor(height * dpr);
    if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
      canvas.width = nextWidth;
      canvas.height = nextHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width: width, height: height };
  }

  function formatTick(value) {
    var abs = Math.abs(value);
    if (abs >= 1000) return value.toFixed(0);
    if (abs >= 10) return value.toFixed(1);
    return value.toFixed(2);
  }

  function draw(hasSelection) {
    if (!ctx) return;
    var size = resize();
    var width = size.width;
    var height = size.height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0c1422";
    ctx.fillRect(0, 0, width, height);

    var info = channels[channel];
    ctx.fillStyle = "#8ea0b8";
    ctx.font = "12px Segoe UI, PingFang SC, Microsoft YaHei, sans-serif";
    var title = I18n.t("chart." + channel);
    if (info.unit) title += " (" + info.unit + ")";
    ctx.fillText(title, 10, 16);

    if (!hasSelection) {
      ctx.fillStyle = "#8ea0b8";
      ctx.fillText(I18n.t("chart.empty"), 10, height / 2);
      return;
    }
    var latestValue = points.length ? info.read(points[points.length - 1]) : null;
    if ((channel === "potential" || channel === "total") && points.length && !Number.isFinite(latestValue)) {
      ctx.fillStyle = "#8ea0b8";
      ctx.fillText(I18n.t("energy.unavailable"), 10, height / 2);
      return;
    }
    if (points.length < 2) {
      ctx.fillStyle = "#8ea0b8";
      ctx.fillText(I18n.t("chart.waiting"), 10, height / 2);
      return;
    }

    var values = [];
    var times = [];
    var min = Infinity;
    var max = -Infinity;
    for (var i = 0; i < points.length; i++) {
      var value = info.read(points[i]);
      if (!Number.isFinite(value) || !Number.isFinite(points[i].time)) continue;
      values.push(value);
      times.push(points[i].time);
      if (value < min) min = value;
      if (value > max) max = value;
    }
    if (values.length < 2) {
      ctx.fillStyle = "#8ea0b8";
      ctx.fillText(I18n.t("chart.waiting"), 10, height / 2);
      return;
    }
    if (max - min < 1e-6) {
      max += 1;
      min -= 1;
    }

    var left = 46;
    var right = 10;
    var top = 28;
    var bottom = 18;
    var plotWidth = Math.max(1, width - left - right);
    var plotHeight = Math.max(1, height - top - bottom);

    ctx.strokeStyle = "rgba(148, 178, 214, 0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, top + plotHeight);
    ctx.lineTo(left + plotWidth, top + plotHeight);
    ctx.stroke();

    ctx.fillStyle = "#8ea0b8";
    ctx.font = "11px Consolas, Cascadia Mono, monospace";
    ctx.fillText(formatTick(max), 4, top + 8);
    ctx.fillText(formatTick(min), 4, top + plotHeight);

    var t0 = times[0];
    var t1 = times[times.length - 1];
    var span = t1 - t0;
    ctx.beginPath();
    for (var p = 0; p < values.length; p++) {
      var x = span > 1e-8
        ? left + ((times[p] - t0) / span) * plotWidth
        : left + (p / (values.length - 1)) * plotWidth;
      var y = top + (1 - (values[p] - min) / (max - min)) * plotHeight;
      if (p === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "#3ee0c5";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (span > 1e-8) {
      ctx.fillStyle = "#8ea0b8";
      ctx.fillText(span.toFixed(2) + " s", left + plotWidth - 42, top + plotHeight + 12);
    }
  }

  return {
    mount: mount,
    setChannel: setChannel,
    currentChannel: currentChannel,
    clear: clear,
    push: push,
    draw: draw
  };
})();
