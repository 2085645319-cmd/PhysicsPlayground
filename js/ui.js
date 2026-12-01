/*
 * 侧边栏控件。数值变化通过回调交给主循环，界面本身不推进物理。
 */
var UI = (function () {
  function formatNumber(value, digits) {
    var number = Number(value) || 0;
    if (digits > 0) return number.toFixed(digits);
    return String(Math.round(number));
  }

  function mount(handlers) {
    var silent = false;
    var nodes = {
      gravity: document.getElementById("gravity"),
      gravityLabel: document.getElementById("gravity-label"),
      gravityValue: document.getElementById("gravity-value"),
      gravityUnit: document.getElementById("gravity-unit"),
      restitution: document.getElementById("restitution"),
      restitutionValue: document.getElementById("restitution-value"),
      damping: document.getElementById("damping"),
      dampingValue: document.getElementById("damping-value"),
      count: document.getElementById("count"),
      countValue: document.getElementById("count-value"),
      radius: document.getElementById("radius"),
      radiusValue: document.getElementById("radius-value"),
      trail: document.getElementById("trail-enabled"),
      trailLength: document.getElementById("trail-length"),
      trailLengthValue: document.getElementById("trail-length-value"),
      fieldPanel: document.getElementById("field-panel"),
      fieldCount: document.getElementById("field-count"),
      fieldStrength: document.getElementById("field-strength"),
      fieldStrengthValue: document.getElementById("field-strength-value"),
      fieldRadius: document.getElementById("field-radius"),
      fieldRadiusValue: document.getElementById("field-radius-value"),
      deleteField: document.getElementById("btn-delete-field"),
      hint: document.getElementById("canvas-hint"),
      ballState: document.getElementById("ball-state"),
      langZh: document.getElementById("lang-zh"),
      langEn: document.getElementById("lang-en"),
      modeDesc: document.getElementById("mode-desc"),
      monitorEmpty: document.getElementById("monitor-empty"),
      monitorData: document.getElementById("monitor-data"),
      monitorObject: document.getElementById("monitor-object"),
      recordButton: document.getElementById("btn-record"),
      exportButton: document.getElementById("btn-export"),
      exportCsvButton: document.getElementById("btn-export-csv"),
      recordStatus: document.getElementById("record-status"),
      summary: document.getElementById("experiment-summary"),
      chartButtons: document.querySelectorAll("#chart-channels button"),
      caseToggle: document.getElementById("case-toggle"),
      caseBody: document.getElementById("case-body"),
      caseList: document.getElementById("case-list"),
      caseStatus: document.getElementById("case-status"),
      caseRestore: document.getElementById("btn-case-restore"),
      pause: document.getElementById("btn-toggle"),
      status: document.getElementById("status-pill"),
      statusText: document.getElementById("status-text"),
      hudCount: document.getElementById("hud-count"),
      hudTime: document.getElementById("hud-time"),
      hudFps: document.getElementById("hud-fps"),
      hudMode: document.getElementById("hud-mode"),
      modes: {
        bounce: document.getElementById("mode-bounce"),
        zero: document.getElementById("mode-zero"),
        attract: document.getElementById("mode-attract"),
        fields: document.getElementById("mode-fields")
      }
    };

    function readParams() {
      return {
        gravity: Number(nodes.gravity.value),
        attraction: Number(nodes.gravity.value),
        restitution: Number(nodes.restitution.value),
        damping: Number(nodes.damping.value),
        baseRadius: Number(nodes.radius.value),
        trailLength: Number(nodes.trailLength.value)
      };
    }

    function emitParams() {
      if (silent) return;
      handlers.onParams(readParams());
      paintValues(currentMode());
    }

    function currentMode() {
      if (nodes.modes.zero.getAttribute("aria-checked") === "true") return "zero";
      if (nodes.modes.attract.getAttribute("aria-checked") === "true") return "attract";
      if (nodes.modes.fields.getAttribute("aria-checked") === "true") return "fields";
      return "bounce";
    }

    function paintFields() {
      nodes.fieldStrengthValue.textContent = formatNumber(nodes.fieldStrength.value, 0);
      nodes.fieldRadiusValue.textContent = formatNumber(nodes.fieldRadius.value, 0) + " px";
    }

    function paintValues(mode) {
      var gravityNumber = Number(nodes.gravity.value);
      if (mode === "zero") {
        nodes.gravityValue.textContent = "0";
        nodes.gravityUnit.textContent = I18n.t("unit.gravityOff");
      } else if (mode === "attract") {
        nodes.gravityValue.textContent = formatNumber(gravityNumber, 0);
        nodes.gravityUnit.textContent = "";
      } else {
        nodes.gravityValue.textContent = formatNumber(gravityNumber, 0);
        nodes.gravityUnit.textContent = "px/s²";
      }
      nodes.restitutionValue.textContent = formatNumber(nodes.restitution.value, 2);
      nodes.dampingValue.textContent = formatNumber(nodes.damping.value, 3);
      nodes.countValue.textContent = formatNumber(nodes.count.value, 0);
      nodes.radiusValue.textContent = formatNumber(nodes.radius.value, 0) + " px";
      nodes.trailLengthValue.textContent = formatNumber(nodes.trailLength.value, 0);
    }

    function bindRange(node, digits, after) {
      node.addEventListener("input", function () {
        if (after) after();
        else emitParams();
        if (digits != null && !after) paintValues(currentMode());
      });
    }

    bindRange(nodes.gravity);
    bindRange(nodes.restitution);
    bindRange(nodes.damping);
    bindRange(nodes.radius);
    bindRange(nodes.trailLength);
    nodes.count.addEventListener("input", function () {
      paintValues(currentMode());
      if (!silent) handlers.onCount(Number(nodes.count.value));
    });
    nodes.trail.addEventListener("change", function () {
      if (!silent) handlers.onTrail(nodes.trail.checked);
    });
    function emitFieldParams() {
      paintFields();
      if (silent) return;
      handlers.onFieldParams(Number(nodes.fieldStrength.value), Number(nodes.fieldRadius.value));
    }
    nodes.fieldStrength.addEventListener("input", emitFieldParams);
    nodes.fieldRadius.addEventListener("input", emitFieldParams);
    nodes.deleteField.addEventListener("click", function () {
      if (!silent) handlers.onDeleteField();
    });
    nodes.recordButton.addEventListener("click", function () {
      if (!silent) handlers.onToggleRecord();
    });
    nodes.exportButton.addEventListener("click", function () {
      if (!silent) handlers.onExport();
    });
    nodes.exportCsvButton.addEventListener("click", function () {
      if (!silent) handlers.onExportCsv();
    });
    nodes.caseToggle.addEventListener("click", function () {
      var open = nodes.caseToggle.getAttribute("aria-expanded") === "true";
      nodes.caseToggle.setAttribute("aria-expanded", open ? "false" : "true");
      nodes.caseBody.hidden = open;
    });
    nodes.caseRestore.addEventListener("click", function () {
      if (!silent) handlers.onRestoreCase();
    });
    renderCases();
    Array.prototype.forEach.call(nodes.chartButtons, function (button) {
      if (!button.hasAttribute("data-channel")) return;
      button.addEventListener("click", function () {
        Array.prototype.forEach.call(nodes.chartButtons, function (other) {
          if (!other.hasAttribute("data-channel")) return;
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
        });
        if (!silent) handlers.onChartChannel(button.getAttribute("data-channel"));
      });
    });

    Object.keys(nodes.modes).forEach(function (mode) {
      nodes.modes[mode].addEventListener("click", function () {
        if (!silent) handlers.onMode(mode);
      });
    });

    document.getElementById("btn-add").addEventListener("click", handlers.onAdd);
    document.getElementById("btn-random").addEventListener("click", handlers.onRandom);
    nodes.pause.addEventListener("click", handlers.onToggleRun);
    document.getElementById("btn-reset").addEventListener("click", handlers.onReset);
    document.getElementById("btn-clear").addEventListener("click", handlers.onClear);
    nodes.langZh.addEventListener("click", function () { I18n.setLang("zh"); });
    nodes.langEn.addEventListener("click", function () { I18n.setLang("en"); });
    var guideCard = document.getElementById("guide-card");
    var guideButton = document.getElementById("btn-guide");
    var guideKey = "physics-playground-guide";
    function guideDismissed() {
      try { return localStorage.getItem(guideKey) === "1"; }
      catch (error) { return false; }
    }
    function showGuide(open) {
      if (!guideCard) return;
      guideCard.hidden = !open;
      if (guideButton) guideButton.setAttribute("aria-expanded", open ? "true" : "false");
    }
    showGuide(!guideDismissed());
    if (guideButton) {
      guideButton.addEventListener("click", function () { showGuide(guideCard.hidden); });
    }
    var dismissGuide = document.getElementById("btn-guide-dismiss");
    if (dismissGuide) {
      dismissGuide.addEventListener("click", function () {
        try { localStorage.setItem(guideKey, "1"); } catch (error) { /* 隐私模式可忽略 */ }
        showGuide(false);
      });
    }
    var quickStart = document.getElementById("btn-quick-start");
    if (quickStart) {
      quickStart.addEventListener("click", function () { handlers.onLoadCase("bounce"); });
    }

    function paintLanguage() {
      var lang = I18n.getLang();
      nodes.langZh.setAttribute("aria-pressed", lang === "zh" ? "true" : "false");
      nodes.langEn.setAttribute("aria-pressed", lang === "en" ? "true" : "false");
    }

    function setChartChannel(name) {
      Array.prototype.forEach.call(nodes.chartButtons, function (button) {
        if (!button.hasAttribute("data-channel")) return;
        var on = button.getAttribute("data-channel") === name;
        button.setAttribute("aria-pressed", on ? "true" : "false");
      });
      Chart.setChannel(name);
    }

    function renderCases() {
      nodes.caseList.innerHTML = "";
      Cases.catalog().forEach(function (item) {
        var card = document.createElement("article");
        card.className = "case-card";
        card.setAttribute("data-case", item.id);
        card.innerHTML = ""
          + "<h3 data-i18n=\"" + item.nameKey + "\"></h3>"
          + "<p data-i18n=\"" + item.goalKey + "\"></p>"
          + "<p data-i18n=\"" + item.principleKey + "\"></p>"
          + "<p class=\"case-watch\" data-i18n=\"" + item.watchKey + "\"></p>"
          + "<p class=\"case-limit\" data-i18n=\"" + item.limitKey + "\"></p>"
          + "<button type=\"button\" data-i18n=\"cases.load\"></button>";
        card.querySelector("button").addEventListener("click", function () {
          handlers.onLoadCase(item.id);
        });
        nodes.caseList.appendChild(card);
      });
      I18n.apply(nodes.caseList);
    }

    function paintCase() {
      var id = Cases.active();
      var item = id ? Cases.find(id) : null;
      nodes.caseRestore.disabled = !item;
      var cards = nodes.caseList.querySelectorAll(".case-card");
      Array.prototype.forEach.call(cards, function (card) {
        card.classList.toggle("is-active", card.getAttribute("data-case") === id);
      });
      if (!item) {
        nodes.caseStatus.textContent = I18n.t("cases.idle");
        return;
      }
      nodes.caseStatus.textContent = I18n.t("cases.loaded", { name: I18n.t(item.nameKey) });
      if (item.hintKey) nodes.hint.textContent = I18n.t(item.hintKey);
    }

    function sync(world) {
      silent = true;
      if (world.mode === "attract") {
        nodes.gravity.disabled = false;
        nodes.gravity.min = "0";
        nodes.gravity.max = "100";
        nodes.gravity.step = "1";
        nodes.gravity.value = String(world.attraction);
        nodes.gravityLabel.textContent = I18n.t("param.attraction");
      } else if (world.mode === "zero") {
        nodes.gravity.disabled = true;
        nodes.gravity.min = "0";
        nodes.gravity.max = "2500";
        nodes.gravity.step = "10";
        nodes.gravity.value = "0";
        nodes.gravityLabel.textContent = I18n.t("param.gravity");
      } else {
        nodes.gravity.disabled = false;
        nodes.gravity.min = "0";
        nodes.gravity.max = "2500";
        nodes.gravity.step = "10";
        nodes.gravity.value = String(world.gravity);
        nodes.gravityLabel.textContent = I18n.t("param.gravity");
      }
      nodes.restitution.value = String(world.restitution);
      nodes.damping.value = String(world.damping);
      nodes.count.value = String(world.targetCount);
      nodes.radius.value = String(world.baseRadius);
      nodes.trail.checked = world.trailEnabled;
      nodes.trailLength.value = String(world.trailLength);
      nodes.trailLength.disabled = !world.trailEnabled;
      nodes.modeDesc.textContent = I18n.t("mode." + world.mode + ".summary");
      Object.keys(nodes.modes).forEach(function (mode) {
        var active = mode === world.mode;
        nodes.modes[mode].setAttribute("aria-checked", active ? "true" : "false");
      });
      nodes.pause.textContent = I18n.t(world.running ? "btn.pause" : "btn.resume");
      nodes.pause.setAttribute("aria-pressed", world.running ? "false" : "true");
      var fields = world.fields || [];
      var selected = world.selectedField >= 0 ? fields[world.selectedField] : null;
      nodes.fieldPanel.hidden = world.mode !== "fields";
      nodes.fieldStrength.value = String(selected ? selected.strength : world.fieldStrength);
      nodes.fieldRadius.value = String(selected ? selected.radius : world.fieldRadius);
      nodes.deleteField.disabled = !selected;
      var selectedLabel = "";
      if (selected) {
        selectedLabel = I18n.t(selected.type === "repulsion" ? "fields.selectedRepulsion" : "fields.selectedAttraction");
      }
      nodes.fieldCount.textContent = I18n.t("fields.count", { n: fields.length }) + selectedLabel;
      nodes.hint.textContent = I18n.t(world.mode === "fields" ? "hint.fields" : "hint.add");
      paintCase();
      paintLanguage();
      silent = false;
      paintValues(world.mode);
      paintFields();
      setStatus(world);
    }

    function setStatus(world) {
      var caseId = typeof Cases !== "undefined" ? Cases.active() : null;
      var item = caseId && Cases.find ? Cases.find(caseId) : null;
      var label = item ? I18n.t(item.nameKey) : I18n.t("mode." + world.mode);
      nodes.status.dataset.state = world.running ? "running" : "paused";
      nodes.statusText.textContent = I18n.t(world.running ? "status.running" : "status.paused", { mode: label });
      nodes.pause.textContent = I18n.t(world.running ? "btn.pause" : "btn.resume");
      nodes.pause.setAttribute("aria-pressed", world.running ? "false" : "true");
      nodes.hudMode.textContent = label;
    }

    function setBallState(world) {
      var pending = world.readyBalls ? world.readyBalls.length : 0;
      var selected = Metrics.findBall(world, world.selectedBallId);
      var key = "";
      var state = "";
      if (pending > 0) {
        key = "ball.waiting";
        state = "waiting";
      } else if (selected) {
        var speed = Math.hypot(selected.vx, selected.vy);
        if (speed >= 18) selected.seenMotion = true;
        var justReleased = selected.releasedAt != null && world.time - selected.releasedAt < 0.7;
        if (justReleased || !world.running || !selected.seenMotion) {
          key = "ball.selected";
          state = "selected";
        } else {
          key = "ball.moving";
          state = "moving";
        }
      }
      nodes.ballState.hidden = !key;
      if (!key) return;
      nodes.ballState.dataset.state = state;
      nodes.ballState.textContent = I18n.t(key);
    }

    function setHud(world, fps) {
      nodes.hudCount.textContent = I18n.t("hud.balls", { n: world.balls.length });
      nodes.hudTime.textContent = world.time.toFixed(1) + " s";
      nodes.hudFps.textContent = Math.round(fps) + " FPS";
    }

    function formatMetric(value) {
      if (!Number.isFinite(value)) return "—";
      var abs = Math.abs(value);
      if (abs >= 1000) return value.toFixed(1);
      if (abs >= 10) return value.toFixed(2);
      return value.toFixed(3);
    }

    function formatEnergy(value) {
      if (value == null) return I18n.t("energy.unavailable");
      return formatMetric(value);
    }

    function setMonitor(world) {
      var state = Metrics.selected(world);
      if (!state) {
        nodes.monitorEmpty.hidden = false;
        nodes.monitorData.hidden = true;
        nodes.monitorEmpty.textContent = I18n.t("monitor.empty");
        return;
      }
      nodes.monitorEmpty.hidden = true;
      nodes.monitorData.hidden = false;
      nodes.monitorObject.textContent = I18n.t("monitor.object", { id: state.id });
      document.getElementById("mon-x").textContent = formatMetric(state.x);
      document.getElementById("mon-y").textContent = formatMetric(state.y);
      document.getElementById("mon-vx").textContent = formatMetric(state.vx);
      document.getElementById("mon-vy").textContent = formatMetric(state.vy);
      document.getElementById("mon-speed").textContent = formatMetric(state.speed);
      document.getElementById("mon-ax").textContent = formatMetric(state.ax);
      document.getElementById("mon-ay").textContent = formatMetric(state.ay);
      document.getElementById("mon-ke").textContent = formatMetric(state.kinetic);
      document.getElementById("mon-pe").textContent = formatEnergy(state.potential);
      document.getElementById("mon-te").textContent = formatEnergy(state.total);
    }

    function setRecorder(world) {
      var active = Recorder.isRecording();
      var notice = active ? null : Recorder.getNotice();
      nodes.recordButton.textContent = I18n.t(active ? "btn.recordStop" : "btn.recordStart");
      nodes.recordStatus.hidden = !active && !notice;
      nodes.recordStatus.textContent = active
        ? I18n.t("recorder.recording", { time: Recorder.elapsed(world).toFixed(1) })
        : (notice ? I18n.t(notice.key, notice.vars) : "");
      var summary = Recorder.getSummary();
      nodes.summary.hidden = !summary || active;
      nodes.exportButton.disabled = active || !summary;
      nodes.exportCsvButton.disabled = active || !summary;
      if (!summary) return;
      document.getElementById("sum-duration").textContent = summary.duration.toFixed(2) + " s";
      document.getElementById("sum-count").textContent = String(summary.objectCount);
      document.getElementById("sum-samples").textContent = String(summary.sampleCount);
      document.getElementById("sum-max").textContent = formatMetric(summary.maximumSpeed);
      document.getElementById("sum-avg").textContent = formatMetric(summary.averageSpeed);
      document.getElementById("sum-energy").textContent = formatEnergy(summary.energyChange);
    }

    return { sync: sync, setStatus: setStatus, setHud: setHud, setMonitor: setMonitor, setRecorder: setRecorder, setBallState: setBallState, setChartChannel: setChartChannel };
  }

  return { mount: mount };
})();
