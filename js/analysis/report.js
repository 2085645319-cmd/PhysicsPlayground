/*
 * 把已有实验记录和对比结果写成一份独立 HTML。
 * 只引用记录器摘要、已保存采样和 Compare 的曲线与差值，不另算一套结论。
 */
var Report = (function () {
  var getWorld = function () { return null; };
  var messageKey = null;
  var messageVars = null;

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function formatNumber(value) {
    if (!isFiniteNumber(value)) return "";
    var abs = Math.abs(value);
    if (abs >= 1000) return value.toFixed(1);
    if (abs >= 10) return value.toFixed(2);
    return value.toFixed(3);
  }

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

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setMessage(key, vars) {
    messageKey = key;
    messageVars = vars || null;
    var node = document.getElementById("report-message");
    if (node) node.textContent = key ? I18n.t(key, messageVars) : "";
  }

  function sourceLabel(experiment) {
    if (experiment.caseNameKey) return I18n.t(experiment.caseNameKey);
    if (experiment.mode) return I18n.t("mode." + experiment.mode);
    return "";
  }

  function paramText(experiment) {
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

  function statValue(value, unit, integer) {
    if (!isFiniteNumber(value)) return I18n.t("compare.missing");
    if (integer) return formatCount(value);
    return formatNumber(value) + (unit ? " " + unit : "");
  }

  function metricLines(value, base, isBase, unit, integer) {
    if (!isFiniteNumber(value)) return [I18n.t("compare.missing")];
    var text = statValue(value, unit, integer);
    if (isBase) return [text, I18n.t("compare.baseline")];
    var diff = Compare.change(value, base);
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

  function defaultName(world, meta) {
    var label = meta && meta.caseNameKey
      ? I18n.t(meta.caseNameKey)
      : I18n.t("mode." + ((meta && meta.mode) || world.mode));
    var now = new Date();
    function two(n) { return (n < 10 ? "0" : "") + n; }
    return label + " " + two(now.getHours()) + ":" + two(now.getMinutes()) + ":" + two(now.getSeconds());
  }

  function currentExperiment(world) {
    var summary = Recorder.getSummary();
    var meta = Recorder.getMeta() || {};
    var payload = Recorder.payload();
    var input = document.getElementById("experiment-name");
    var name = input && input.value.trim();
    if (!name) name = defaultName(world, meta);
    return {
      id: "current",
      name: name,
      mode: meta.mode || "",
      caseNameKey: meta.caseNameKey || null,
      focusObjectId: meta.focusObjectId == null ? null : meta.focusObjectId,
      startedAt: payload.startedAt,
      params: meta.params || {},
      summary: summary,
      series: Recorder.focusSeries()
    };
  }

  function statRows() {
    return [
      { label: I18n.t("summary.duration"), unit: "s", read: function (item) { return item.summary.duration; } },
      { label: I18n.t("summary.count"), unit: "", integer: true, read: function (item) { return item.summary.objectCount; } },
      { label: I18n.t("summary.samples"), unit: "", integer: true, read: function (item) { return item.summary.sampleCount; } },
      { label: I18n.t("summary.max"), unit: "px/s", read: function (item) { return item.summary.maximumSpeed; } },
      { label: I18n.t("summary.avg"), unit: "px/s", read: function (item) { return item.summary.averageSpeed; } },
      { label: I18n.t("summary.energy"), unit: "", read: function (item) { return item.summary.energyChange; } }
    ];
  }

  function chartSpec(items, channel) {
    var series = [];
    var notes = [];
    for (var i = 0; i < items.length; i++) {
      var experiment = items[i].experiment;
      var result = Compare.seriesFor(experiment, channel);
      if (!result.ok) {
        var reasonKey = result.reason === "noFocus" ? "compare.noFocus" : "compare.tooFew";
        notes.push(I18n.t(reasonKey, { name: experiment.name }));
        continue;
      }
      if (result.skipped) notes.push(I18n.t("compare.skipped", { name: experiment.name, n: result.skipped }));
      series.push({
        name: experiment.name,
        color: items[i].color,
        segments: result.segments
      });
    }
    return { series: series, notes: notes, empty: I18n.t("report.noCurve") };
  }

  function paragraphs(lines) {
    var html = "";
    for (var i = 0; i < lines.length; i++) html += "<p>" + escapeHtml(lines[i]) + "</p>";
    return html;
  }

  function buildHtml(items) {
    var rows = statRows();
    var baseline = items[0];
    for (var i = 0; i < items.length; i++) {
      if (items[i].baseline) baseline = items[i];
    }
    var generated = new Date();
    var stamp = I18n.getLang() === "en" ? generated.toLocaleString("en") : generated.toLocaleString("zh-CN");
    var body = "";
    body += "<h1>" + escapeHtml(I18n.t("report.title")) + "</h1>";
    body += "<p class=\"meta\">" + escapeHtml(I18n.t("report.generated", { time: stamp })) + "</p>";
    body += "<p class=\"note\">" + escapeHtml(I18n.t("report.note")) + "</p>";

    for (var n = 0; n < items.length; n++) {
      var experiment = items[n].experiment;
      body += "<section class=\"card\">";
      body += "<h2>" + escapeHtml(experiment.name) + "</h2>";
      body += "<p>" + escapeHtml(sourceLabel(experiment)) + "</p>";
      body += "<h3>" + escapeHtml(I18n.t("report.params")) + "</h3>";
      body += "<p>" + escapeHtml(paramText(experiment)) + "</p>";
      body += "<p>" + escapeHtml(experiment.focusObjectId == null
        ? I18n.t("compare.noObject")
        : I18n.t("compare.focus", { id: experiment.focusObjectId })) + "</p>";
      body += "<h3>" + escapeHtml(I18n.t("report.stats")) + "</h3><dl>";
      for (var s = 0; s < rows.length; s++) {
        body += "<dt>" + escapeHtml(rows[s].label) + "</dt><dd>"
          + escapeHtml(statValue(rows[s].read(experiment), rows[s].unit, rows[s].integer)) + "</dd>";
      }
      body += "</dl></section>";
    }

    if (items.length >= 2) {
      body += "<section class=\"card\"><h2>" + escapeHtml(I18n.t("report.compare")) + "</h2>";
      body += "<p>" + escapeHtml(I18n.t("report.baselineIs", { name: baseline.experiment.name })) + "</p>";
      body += "<div class=\"table-wrap\"><table><thead><tr><th>"
        + escapeHtml(I18n.t("compare.tableTitle")) + "</th>";
      for (var h = 0; h < items.length; h++) {
        body += "<th>" + escapeHtml(items[h].experiment.name) + "</th>";
      }
      body += "</tr></thead><tbody>";
      for (var r = 0; r < rows.length; r++) {
        var baseValue = rows[r].read(baseline.experiment);
        body += "<tr><th>" + escapeHtml(rows[r].label) + "</th>";
        for (var c = 0; c < items.length; c++) {
          var lines = metricLines(
            rows[r].read(items[c].experiment),
            baseValue,
            items[c].experiment.id === baseline.experiment.id,
            rows[r].unit,
            rows[r].integer
          );
          body += "<td>" + paragraphs(lines) + "</td>";
        }
        body += "</tr>";
      }
      body += "</tbody></table></div></section>";
    }

    var charts = {
      "chart-speed": chartSpec(items, "speed"),
      "chart-x": chartSpec(items, "x"),
      "chart-y": chartSpec(items, "y")
    };
    var channels = [
      { id: "chart-speed", label: I18n.t("compare.speed") },
      { id: "chart-x", label: I18n.t("compare.x") },
      { id: "chart-y", label: I18n.t("compare.y") }
    ];
    body += "<section class=\"card\"><h2>" + escapeHtml(I18n.t("report.curves")) + "</h2>";
    body += "<p>" + escapeHtml(I18n.t("compare.axis")) + "</p>";
    body += "<ul class=\"legend\">";
    for (var legend = 0; legend < items.length; legend++) {
      body += "<li><span class=\"swatch\" style=\"background:" + escapeHtml(items[legend].color)
        + "\"></span>" + escapeHtml(items[legend].experiment.name) + "</li>";
    }
    body += "</ul>";
    for (var ch = 0; ch < channels.length; ch++) {
      var spec = charts[channels[ch].id];
      body += "<h3>" + escapeHtml(channels[ch].label) + "</h3>";
      for (var note = 0; note < spec.notes.length; note++) {
        body += "<p class=\"warn\">" + escapeHtml(spec.notes[note]) + "</p>";
      }
      body += "<canvas id=\"" + channels[ch].id + "\" width=\"720\" height=\"220\"></canvas>";
    }
    body += "</section>";

    var data = JSON.stringify(charts).replace(/</g, "\\u003c");
    return "<!DOCTYPE html><html lang=\"" + (I18n.getLang() === "en" ? "en" : "zh-CN") + "\"><head><meta charset=\"utf-8\">"
      + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
      + "<title>" + escapeHtml(I18n.t("report.title")) + "</title><style>"
      + "body{margin:0;background:#08111d;color:#e7eef8;font:15px/1.5 Segoe UI,Microsoft YaHei,sans-serif;}"
      + "main{max-width:780px;margin:0 auto;padding:28px 20px 48px;}"
      + "h1{font-size:28px;margin:0 0 8px;}h2{font-size:20px;margin:0 0 8px;}h3{font-size:14px;margin:16px 0 6px;color:#b7c6da;}"
      + "p{margin:6px 0;} .meta,.note{color:#8ea0b8;} .warn{color:#c4b48a;}"
      + ".card{margin-top:18px;padding:16px;border:1px solid rgba(148,178,214,.25);border-radius:14px;background:#101a2b;}"
      + "dl{display:grid;grid-template-columns:140px 1fr;gap:6px 12px;margin:8px 0 0;}dt{color:#8ea0b8;}dd{margin:0;}"
      + "table{border-collapse:collapse;width:100%;}th,td{border-bottom:1px solid rgba(148,178,214,.2);padding:8px;text-align:left;vertical-align:top;}"
      + "td p{margin:0 0 4px;} .table-wrap{overflow-x:auto;} canvas{display:block;width:100%;height:auto;background:#0c1422;border-radius:10px;}"
      + ".legend{display:flex;flex-wrap:wrap;gap:10px 16px;padding:0;margin:10px 0;list-style:none;}"
      + ".swatch{display:inline-block;width:12px;height:12px;margin-right:6px;border-radius:3px;vertical-align:-1px;}"
      + "</style></head><body><main>" + body + "</main><script>(function(){var charts=" + data + ";"
      + "function draw(id){var spec=charts[id];var canvas=document.getElementById(id);if(!canvas||!spec)return;"
      + "var ctx=canvas.getContext('2d');var width=canvas.width;var height=canvas.height;"
      + "ctx.clearRect(0,0,width,height);ctx.fillStyle='#0c1422';ctx.fillRect(0,0,width,height);"
      + "var series=spec.series||[];if(!series.length){ctx.fillStyle='#8ea0b8';ctx.font='14px Segoe UI, Microsoft YaHei, sans-serif';ctx.fillText(spec.empty||'',16,36);return;}"
      + "var tMin=Infinity,tMax=-Infinity,vMin=Infinity,vMax=-Infinity;"
      + "for(var i=0;i<series.length;i++){var segments=series[i].segments||[];for(var s=0;s<segments.length;s++){var points=segments[s];for(var p=0;p<points.length;p++){var t=points[p].t,v=points[p].v;if(t<tMin)tMin=t;if(t>tMax)tMax=t;if(v<vMin)vMin=v;if(v>vMax)vMax=v;}}}"
      + "var left=54,right=16,top=16,bottom=28;var plotWidth=Math.max(1,width-left-right);var plotHeight=Math.max(1,height-top-bottom);"
      + "if(tMax-tMin<1e-9){tMin-=0.5;tMax+=0.5;}if(vMax-vMin<1e-9){vMin-=1;vMax+=1;}"
      + "function xOf(t){return left+((t-tMin)/(tMax-tMin))*plotWidth;}function yOf(v){return top+((vMax-v)/(vMax-vMin))*plotHeight;}"
      + "ctx.strokeStyle='rgba(148,178,214,0.25)';ctx.strokeRect(left,top,plotWidth,plotHeight);"
      + "ctx.fillStyle='#8ea0b8';ctx.font='12px Segoe UI, Microsoft YaHei, sans-serif';"
      + "ctx.fillText(String(vMax),8,top+10);ctx.fillText(String(vMin),8,top+plotHeight);"
      + "ctx.fillText(String(tMin)+' s',left,height-8);ctx.fillText(String(tMax)+' s',left+plotWidth-48,height-8);"
      + "for(var n=0;n<series.length;n++){ctx.beginPath();ctx.strokeStyle=series[n].color;ctx.lineWidth=1.8;var started=false;var segs=series[n].segments||[];"
      + "for(var a=0;a<segs.length;a++){var pts=segs[a];if(pts.length<2)continue;ctx.moveTo(xOf(pts[0].t),yOf(pts[0].v));for(var k=1;k<pts.length;k++)ctx.lineTo(xOf(pts[k].t),yOf(pts[k].v));started=true;}"
      + "if(started)ctx.stroke();for(var b=0;b<segs.length;b++){if(segs[b].length!==1)continue;ctx.beginPath();ctx.fillStyle=series[n].color;ctx.arc(xOf(segs[b][0].t),yOf(segs[b][0].v),2.4,0,Math.PI*2);ctx.fill();}}"
      + "}['chart-speed','chart-x','chart-y'].forEach(draw);})();<\/script></body></html>";
  }

  function subjects() {
    var selected = Compare.selection();
    if (selected.length) return { source: "saved", items: selected };
    if (!Recorder.getSummary()) return null;
    var world = getWorld();
    if (!world) return null;
    return {
      source: "current",
      items: [{ experiment: currentExperiment(world), color: "#3ee0c5", baseline: true }]
    };
  }

  function download(html) {
    var blob = new Blob([html], { type: "text/html" });
    var link = document.createElement("a");
    var url = URL.createObjectURL(blob);
    link.href = url;
    link.download = "physics-playground-report.html";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportHtml() {
    try {
      if (Recorder.isRecording()) {
        setMessage("report.needStop");
        return null;
      }
      var picked = subjects();
      if (!picked) {
        setMessage("report.needData");
        return null;
      }
      var html = buildHtml(picked.items);
      download(html);
      setMessage(picked.source === "saved" ? "report.exportedSaved" : "report.exportedCurrent", {
        n: picked.items.length
      });
      return html;
    } catch (err) {
      setMessage("report.failed");
      return null;
    }
  }

  function mount(options) {
    getWorld = options && options.getWorld ? options.getWorld : getWorld;
    var button = document.getElementById("btn-export-report");
    if (button) button.addEventListener("click", exportHtml);
  }

  function refresh() {
    if (messageKey) setMessage(messageKey, messageVars);
  }

  return {
    mount: mount,
    refresh: refresh,
    buildHtml: function () {
      var picked = subjects();
      return picked ? buildHtml(picked.items) : "";
    },
    exportHtml: exportHtml
  };
})();
