/*
 * 把已保存实验按真实模拟时间叠在同一张图上。
 * 不改采样值，也不把不同实验的采样点按序号对齐。
 */
var Compare = (function () {
  var COLORS = ["#3ee0c5", "#ffb020", "#7aa2ff", "#ff8fa3", "#c4f54a", "#d6b4ff"];
  var canvas = null;
  var ctx = null;
  var channel = "speed";
  var selected = {};
  var baselineId = null;
  var messageKey = null;
  var messageVars = null;
  var renameId = null;
  var deleteId = null;
  var getWorld = function () { return null; };

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  // 列式曲线：x / y 直接取，速率由速度分量现算，空缺（null）留给下面分段。
  function valueAt(series, name, index) {
    if (name === "x") return series.x[index];
    if (name === "y") return series.y[index];
    var vx = series.vx[index];
    var vy = series.vy[index];
    if (!isFiniteNumber(vx) || !isFiniteNumber(vy)) return null;
    return Math.hypot(vx, vy);
  }

  function seriesFor(experiment, name) {
    if (!experiment) return { ok: false, reason: "missing", segments: [], skipped: 0 };
    if (experiment.focusObjectId == null) {
      return { ok: false, reason: "noFocus", segments: [], skipped: 0 };
    }
    var series = experiment.series;
    if (!series || !Array.isArray(series.t)) {
      return { ok: false, reason: "tooFew", segments: [], skipped: 0 };
    }
    var segments = [];
    var current = [];
    var skipped = 0;
    for (var i = 0; i < series.t.length; i++) {
      var elapsed = series.t[i];
      var value = valueAt(series, name, i);
      if (!isFiniteNumber(elapsed) || !isFiniteNumber(value)) {
        skipped += 1;
        if (current.length) {
          segments.push(current);
          current = [];
        }
        continue;
      }
      current.push({ t: elapsed, v: value });
    }
    if (current.length) segments.push(current);
    var drawable = 0;
    for (var s = 0; s < segments.length; s++) {
      if (segments[s].length >= 2) drawable += segments[s].length;
    }
    if (drawable < 2) return { ok: false, reason: "tooFew", segments: [], skipped: skipped };
    return { ok: true, reason: null, segments: segments, skipped: skipped };
  }

  function change(value, base) {
    if (!isFiniteNumber(value) || !isFiniteNumber(base)) {
      return { delta: null, percent: null, reason: "missing" };
    }
    var delta = value - base;
    if (base === 0) return { delta: delta, percent: null, reason: "zeroBase" };
    // 用绝对值作分母：能量变化这类负基线，百分比符号才不会反过来。
    var percent = (delta / Math.abs(base)) * 100;
    if (!isFiniteNumber(percent)) return { delta: delta, percent: null, reason: "missing" };
    return { delta: delta, percent: percent, reason: null };
  }

  function colorFor(id) {
    var list = Library.list();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return COLORS[i % COLORS.length];
    }
    return COLORS[0];
  }

  function selectedExperiments() {
    var list = Library.list();
    var picked = [];
    for (var i = 0; i < list.length; i++) {
      if (selected[list[i].id]) picked.push(list[i]);
    }
    return picked;
  }

  function ensureBaseline(picked) {
    var found = false;
    for (var i = 0; i < picked.length; i++) {
      if (picked[i].id === baselineId) found = true;
    }
    if (!found) baselineId = picked.length ? picked[0].id : null;
  }

  function formatNumber(value) {
    if (!isFiniteNumber(value)) return "";
    var abs = Math.abs(value);
    var text = abs >= 1000 ? value.toFixed(1) : abs >= 10 ? value.toFixed(2) : value.toFixed(3);
    return text;
  }

  // 物体数量、采样点数这类整数量不该出现小数。
  function formatCount(value) {
    if (!isFiniteNumber(value)) return "";
    return String(Math.round(value));
  }

  function formatSigned(value) {
    if (!isFiniteNumber(value)) return "";
    var body = formatNumber(Math.abs(value));
    if (value > 0) return "+" + body;
    if (value < 0) return "-" + body;
    return body;
  }

  function formatSignedCount(value) {
    if (!isFiniteNumber(value)) return "";
    var body = formatCount(Math.abs(value));
    if (value > 0) return "+" + body;
    if (value < 0) return "-" + body;
    return body;
  }

  function sourceLabel(experiment) {
    if (experiment.caseNameKey) return I18n.t(experiment.caseNameKey);
    if (experiment.mode) return I18n.t("mode." + experiment.mode);
    return "";
  }

  function paramLabel(experiment) {
    var params = experiment.params || {};
    var lead = experiment.mode === "attract"
      ? I18n.t("compare.attraction", { value: formatNumber(params.attraction) })
      : I18n.t("compare.gravity", { value: formatNumber(params.gravity) });
    return lead + " · " + I18n.t("compare.params", {
      e: formatNumber(params.restitution),
      d: formatNumber(params.damping),
      r: formatNumber(params.baseRadius),
      fields: params.fieldCount == null ? 0 : params.fieldCount
    });
  }

  function defaultName(world, meta) {
    var label = meta && meta.caseNameKey
      ? I18n.t(meta.caseNameKey)
      : I18n.t("mode." + ((meta && meta.mode) || world.mode));
    var now = new Date();
    function two(n) { return (n < 10 ? "0" : "") + n; }
    return label + " " + two(now.getHours()) + ":" + two(now.getMinutes()) + ":" + two(now.getSeconds());
  }

  // 模式、参数和焦点小球都在记录开始时快照，保存时不再读当时的场景。
  function buildDraft(name) {
    var summary = Recorder.getSummary();
    var meta = Recorder.getMeta() || {};
    var payload = Recorder.payload();
    return {
      name: name,
      mode: meta.mode || "",
      caseId: meta.caseId || null,
      caseNameKey: meta.caseNameKey || null,
      focusObjectId: meta.focusObjectId == null ? null : meta.focusObjectId,
      startedAt: payload.startedAt,
      params: meta.params || {},
      summary: summary,
      series: Recorder.focusSeries()
    };
  }

  function setMessage(key, vars) {
    messageKey = key;
    messageVars = vars || null;
    var node = document.getElementById("save-message");
    if (node) node.textContent = key ? I18n.t(key, messageVars) : "";
  }

  function saveCurrent() {
    if (Recorder.isRecording()) {
      setMessage("compare.needStop");
      return;
    }
    if (!Recorder.getSummary()) {
      setMessage("compare.needSummary");
      return;
    }
    if (!Recorder.focusSeries()) {
      setMessage("compare.noSeries");
      return;
    }
    var world = getWorld();
    if (!world) return;
    var input = document.getElementById("experiment-name");
    var name = input && input.value.trim();
    if (!name) name = defaultName(world, Recorder.getMeta());
    var result = Library.save(buildDraft(name));
    if (!result.ok) {
      if (result.reason === "tooLarge") {
        setMessage("compare.tooLarge", {
          kb: Math.round((result.chars || 0) / 1024),
          limit: Math.round((result.limit || 0) / 1024)
        });
      } else if (result.reason === "full") setMessage("compare.storageFull");
      else if (result.reason === "tooMany") setMessage("compare.tooMany", { n: Library.MAX_EXPERIMENTS });
      else if (result.reason === "quota") setMessage("compare.quota");
      else if (result.reason === "name") setMessage("compare.nameEmpty");
      else setMessage("compare.readFailed");
      return;
    }
    if (input) input.value = "";
    selected[result.experiment.id] = false;
    setMessage("compare.saved", { name: result.experiment.name });
    render();
  }

  function metricLines(value, base, isBase, unit, integer) {
    if (!isFiniteNumber(value)) return [I18n.t("compare.missing")];
    var text = integer ? formatCount(value) : formatNumber(value) + (unit ? " " + unit : "");
    if (isBase) return [text, I18n.t("compare.baseline")];
    var diff = change(value, base);
    var lines = [text];
    if (diff.delta == null) {
      lines.push(I18n.t("compare.missing"));
      return lines;
    }
    lines.push(I18n.t("compare.delta", {
      value: integer ? formatSignedCount(diff.delta) : formatSigned(diff.delta)
    }));
    if (diff.reason === "zeroBase") lines.push(I18n.t("compare.zeroBase"));
    else if (isFiniteNumber(diff.percent)) lines.push(I18n.t("compare.percent", { value: formatSigned(diff.percent) }));
    return lines;
  }

  function renderNotice() {
    var node = document.getElementById("compare-storage");
    if (!node) return;
    var item = Library.notice();
    node.hidden = !item;
    node.textContent = item ? I18n.t(item.key, item.vars) : "";
  }

  function renderList() {
    var list = Library.list();
    var root = document.getElementById("saved-list");
    var empty = document.getElementById("saved-empty");
    var count = document.getElementById("saved-count");
    if (!root) return;
    if (count) {
      count.textContent = I18n.t("compare.count", { n: list.length, max: Library.MAX_EXPERIMENTS });
    }
    if (empty) empty.hidden = list.length > 0;
    root.innerHTML = "";
    for (var i = 0; i < list.length; i++) {
      root.appendChild(renderCard(list[i], i));
    }
  }

  function renderCard(experiment, index) {
    var card = document.createElement("article");
    card.className = "saved-card";
    if (selected[experiment.id]) card.classList.add("is-selected");

    var head = document.createElement("div");
    head.className = "saved-head";
    var label = document.createElement("label");
    var box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !!selected[experiment.id];
    box.addEventListener("change", function () {
      selected[experiment.id] = box.checked;
      render();
    });
    var title = document.createElement("span");
    title.textContent = experiment.name;
    label.appendChild(box);
    label.appendChild(title);
    head.appendChild(label);

    var swatch = document.createElement("span");
    swatch.className = "compare-swatch";
    swatch.style.background = COLORS[index % COLORS.length];
    head.appendChild(swatch);
    card.appendChild(head);

    var meta = document.createElement("p");
    meta.textContent = sourceLabel(experiment);
    card.appendChild(meta);
    var params = document.createElement("p");
    params.textContent = paramLabel(experiment);
    card.appendChild(params);
    var focus = document.createElement("p");
    focus.textContent = experiment.focusObjectId == null
      ? I18n.t("compare.noObject")
      : I18n.t("compare.focus", { id: experiment.focusObjectId });
    card.appendChild(focus);

    if (renameId === experiment.id) card.appendChild(renameForm(experiment));
    else if (deleteId === experiment.id) card.appendChild(deleteForm(experiment));
    else card.appendChild(actionRow(experiment));
    return card;
  }

  function actionRow(experiment) {
    var row = document.createElement("div");
    row.className = "saved-actions";
    var baseline = document.createElement("label");
    var radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "compare-baseline";
    radio.checked = baselineId === experiment.id;
    radio.disabled = !selected[experiment.id];
    radio.addEventListener("change", function () {
      if (!selected[experiment.id]) return;
      baselineId = experiment.id;
      render();
    });
    baseline.appendChild(radio);
    var baselineText = document.createElement("span");
    baselineText.textContent = I18n.t("compare.baseline");
    baseline.appendChild(baselineText);
    row.appendChild(baseline);

    var rename = document.createElement("button");
    rename.type = "button";
    rename.textContent = I18n.t("compare.rename");
    rename.addEventListener("click", function () {
      renameId = experiment.id;
      deleteId = null;
      render();
    });
    var remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = I18n.t("compare.delete");
    remove.addEventListener("click", function () {
      deleteId = experiment.id;
      renameId = null;
      render();
    });
    row.appendChild(rename);
    row.appendChild(remove);
    return row;
  }

  function renameForm(experiment) {
    var form = document.createElement("form");
    form.className = "saved-form";
    var input = document.createElement("input");
    input.type = "text";
    input.value = experiment.name;
    input.maxLength = 80;
    form.appendChild(input);
    var apply = document.createElement("button");
    apply.type = "submit";
    apply.textContent = I18n.t("compare.renameApply");
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = I18n.t("compare.renameCancel");
    cancel.addEventListener("click", function () {
      renameId = null;
      render();
    });
    form.appendChild(apply);
    form.appendChild(cancel);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var result = Library.rename(experiment.id, input.value);
      if (!result.ok && result.reason === "name") {
        setMessage("compare.nameEmpty");
        return;
      }
      if (!result.ok && result.reason === "quota") {
        setMessage("compare.quota");
        return;
      }
      renameId = null;
      setMessage("compare.renamed", { name: result.ok ? result.experiment.name : experiment.name });
      render();
    });
    return form;
  }

  function deleteForm(experiment) {
    var form = document.createElement("div");
    form.className = "saved-form";
    var ask = document.createElement("p");
    ask.textContent = I18n.t("compare.deleteAsk", { name: experiment.name });
    var confirm = document.createElement("button");
    confirm.type = "button";
    confirm.textContent = I18n.t("compare.deleteConfirm");
    confirm.addEventListener("click", function () {
      var result = Library.remove(experiment.id);
      if (!result.ok && result.reason === "quota") {
        setMessage("compare.quota");
        return;
      }
      delete selected[experiment.id];
      if (baselineId === experiment.id) baselineId = null;
      deleteId = null;
      setMessage("compare.deleted", { name: experiment.name });
      render();
    });
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = I18n.t("compare.renameCancel");
    cancel.addEventListener("click", function () {
      deleteId = null;
      render();
    });
    form.appendChild(ask);
    form.appendChild(confirm);
    form.appendChild(cancel);
    return form;
  }

  function renderLegend(drawn) {
    var root = document.getElementById("compare-legend");
    if (!root) return;
    root.innerHTML = "";
    if (!drawn.length) {
      root.hidden = true;
      return;
    }
    root.hidden = false;
    var title = document.createElement("p");
    title.textContent = I18n.t("compare.legend");
    root.appendChild(title);
    var list = document.createElement("ul");
    for (var i = 0; i < drawn.length; i++) {
      var item = document.createElement("li");
      var swatch = document.createElement("span");
      swatch.className = "compare-swatch";
      swatch.style.background = drawn[i].color;
      var name = document.createElement("span");
      name.textContent = drawn[i].name;
      item.appendChild(swatch);
      item.appendChild(name);
      list.appendChild(item);
    }
    root.appendChild(list);
  }

  function renderReasons(reasons) {
    var node = document.getElementById("compare-reasons");
    if (!node) return;
    node.innerHTML = "";
    if (!reasons.length) {
      node.hidden = true;
      return;
    }
    node.hidden = false;
    for (var i = 0; i < reasons.length; i++) {
      var line = document.createElement("p");
      line.textContent = reasons[i];
      node.appendChild(line);
    }
  }

  function renderTable(picked) {
    var wrap = document.getElementById("compare-table");
    if (!wrap) return;
    wrap.innerHTML = "";
    if (picked.length < 2) return;
    ensureBaseline(picked);
    var base = null;
    for (var i = 0; i < picked.length; i++) {
      if (picked[i].id === baselineId) base = picked[i];
    }
    if (!base) base = picked[0];
    var rows = [
      { key: "duration", label: I18n.t("summary.duration"), unit: "s", read: function (item) { return item.summary.duration; } },
      { key: "count", label: I18n.t("summary.count"), unit: "", integer: true, read: function (item) { return item.summary.objectCount; } },
      { key: "samples", label: I18n.t("summary.samples"), unit: "", integer: true, read: function (item) { return item.summary.sampleCount; } },
      { key: "max", label: I18n.t("summary.max"), unit: "px/s", read: function (item) { return item.summary.maximumSpeed; } },
      { key: "avg", label: I18n.t("summary.avg"), unit: "px/s", read: function (item) { return item.summary.averageSpeed; } },
      { key: "energy", label: I18n.t("summary.energy"), unit: "", read: function (item) { return item.summary.energyChange; } }
    ];
    var title = document.createElement("h3");
    title.textContent = I18n.t("compare.tableTitle");
    wrap.appendChild(title);
    var scroller = document.createElement("div");
    scroller.className = "compare-table-wrap";
    var table = document.createElement("table");
    var head = document.createElement("tr");
    var corner = document.createElement("th");
    corner.textContent = I18n.t("compare.tableTitle");
    head.appendChild(corner);
    for (var c = 0; c < picked.length; c++) {
      var th = document.createElement("th");
      th.textContent = picked[c].name;
      head.appendChild(th);
    }
    table.appendChild(head);
    for (var r = 0; r < rows.length; r++) {
      var tr = document.createElement("tr");
      var thLabel = document.createElement("th");
      thLabel.textContent = rows[r].label;
      tr.appendChild(thLabel);
      var baseValue = rows[r].read(base);
      for (var col = 0; col < picked.length; col++) {
        var td = document.createElement("td");
        var lines = metricLines(rows[r].read(picked[col]), baseValue, picked[col].id === base.id, rows[r].unit, rows[r].integer);
        for (var line = 0; line < lines.length; line++) {
          var p = document.createElement("p");
          p.textContent = lines[line];
          td.appendChild(p);
        }
        tr.appendChild(td);
      }
      table.appendChild(tr);
    }
    scroller.appendChild(table);
    wrap.appendChild(scroller);
  }

  function resize() {
    if (!canvas) return null;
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

  function drawMessage(text) {
    var size = resize();
    if (!size) return;
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.fillStyle = "#0c1422";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.fillStyle = "#8ea0b8";
    ctx.font = "12px Segoe UI, Microsoft YaHei, sans-serif";
    ctx.fillText(text, 12, 28);
  }

  function draw() {
    if (!ctx) return;
    var picked = selectedExperiments();
    ensureBaseline(picked);
    if (picked.length < 2) {
      drawMessage(I18n.t("compare.needTwo"));
      renderLegend([]);
      renderReasons([]);
      renderTable(picked);
      return;
    }
    var drawn = [];
    var reasons = [];
    var tMin = Infinity;
    var tMax = -Infinity;
    var vMin = Infinity;
    var vMax = -Infinity;
    for (var i = 0; i < picked.length; i++) {
      var series = seriesFor(picked[i], channel);
      if (!series.ok) {
        var reasonKey = series.reason === "noFocus" ? "compare.noFocus" : "compare.tooFew";
        reasons.push(I18n.t(reasonKey, { name: picked[i].name }));
        continue;
      }
      if (series.skipped) reasons.push(I18n.t("compare.skipped", { name: picked[i].name, n: series.skipped }));
      drawn.push({ name: picked[i].name, color: colorFor(picked[i].id), segments: series.segments });
      for (var s = 0; s < series.segments.length; s++) {
        var segment = series.segments[s];
        for (var p = 0; p < segment.length; p++) {
          if (segment[p].t < tMin) tMin = segment[p].t;
          if (segment[p].t > tMax) tMax = segment[p].t;
          if (segment[p].v < vMin) vMin = segment[p].v;
          if (segment[p].v > vMax) vMax = segment[p].v;
        }
      }
    }
    renderLegend(drawn);
    renderReasons(reasons);
    renderTable(picked);
    if (!drawn.length) {
      drawMessage(reasons[0] || I18n.t("compare.needTwo"));
      return;
    }
    var size = resize();
    if (!size) return;
    var width = size.width;
    var height = size.height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0c1422";
    ctx.fillRect(0, 0, width, height);
    var left = 46;
    var right = 10;
    var top = 16;
    var bottom = 22;
    var plotWidth = Math.max(1, width - left - right);
    var plotHeight = Math.max(1, height - top - bottom);
    if (tMax - tMin < 1e-9) { tMin -= 0.5; tMax += 0.5; }
    if (vMax - vMin < 1e-9) { vMin -= 1; vMax += 1; }
    function xOf(t) { return left + ((t - tMin) / (tMax - tMin)) * plotWidth; }
    function yOf(v) { return top + ((vMax - v) / (vMax - vMin)) * plotHeight; }
    ctx.strokeStyle = "rgba(148, 178, 214, 0.25)";
    ctx.strokeRect(left, top, plotWidth, plotHeight);
    ctx.fillStyle = "#8ea0b8";
    ctx.font = "11px Segoe UI, Microsoft YaHei, sans-serif";
    ctx.fillText(formatNumber(vMax), 4, top + 8);
    ctx.fillText(formatNumber(vMin), 4, top + plotHeight);
    ctx.fillText(formatNumber(tMin) + " s", left, height - 6);
    ctx.fillText(formatNumber(tMax) + " s", left + plotWidth - 42, height - 6);
    for (var n = 0; n < drawn.length; n++) {
      ctx.beginPath();
      ctx.strokeStyle = drawn[n].color;
      ctx.lineWidth = 1.6;
      var started = false;
      for (var seg = 0; seg < drawn[n].segments.length; seg++) {
        var points = drawn[n].segments[seg];
        if (points.length < 2) continue;
        ctx.moveTo(xOf(points[0].t), yOf(points[0].v));
        for (var k = 1; k < points.length; k++) ctx.lineTo(xOf(points[k].t), yOf(points[k].v));
        started = true;
      }
      if (started) ctx.stroke();
      for (var lone = 0; lone < drawn[n].segments.length; lone++) {
        var only = drawn[n].segments[lone];
        if (only.length !== 1) continue;
        ctx.beginPath();
        ctx.fillStyle = drawn[n].color;
        ctx.arc(xOf(only[0].t), yOf(only[0].v), 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function render() {
    ensureBaseline(selectedExperiments());
    renderNotice();
    renderList();
    if (messageKey) setMessage(messageKey, messageVars);
    var buttons = document.querySelectorAll("#compare-channels button");
    Array.prototype.forEach.call(buttons, function (button) {
      button.setAttribute("aria-pressed", button.getAttribute("data-compare") === channel ? "true" : "false");
    });
    draw();
  }

  function mount(options) {
    getWorld = options && options.getWorld ? options.getWorld : getWorld;
    canvas = document.getElementById("compare-canvas");
    if (canvas) ctx = canvas.getContext("2d");
    var saveButton = document.getElementById("btn-save-experiment");
    if (saveButton) saveButton.addEventListener("click", saveCurrent);
    var buttons = document.querySelectorAll("#compare-channels button");
    Array.prototype.forEach.call(buttons, function (button) {
      button.addEventListener("click", function () {
        channel = button.getAttribute("data-compare") || "speed";
        Array.prototype.forEach.call(buttons, function (other) {
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
        });
        draw();
      });
    });
    window.addEventListener("resize", draw);
    render();
  }

  function selection() {
    var picked = selectedExperiments();
    ensureBaseline(picked);
    var items = [];
    for (var i = 0; i < picked.length; i++) {
      items.push({
        experiment: picked[i],
        color: colorFor(picked[i].id),
        baseline: picked[i].id === baselineId
      });
    }
    return items;
  }

  return {
    mount: mount,
    refresh: render,
    seriesFor: seriesFor,
    change: change,
    selection: selection,
    channel: function () { return channel; }
  };
})();
