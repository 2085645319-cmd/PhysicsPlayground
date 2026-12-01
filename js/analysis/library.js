/*
 * 已保存实验的本地列表。只保存记录器已经生成的数据，不改采样过程。
 * 存储格式 v2：每条实验保留汇总、参数和焦点小球的列式曲线。
 */
var Library = (function () {
  var STORAGE_KEY = "physics-playground-experiments";
  var VERSION = 2;
  var MAX_EXPERIMENTS = 6;
  var MAX_RECORD_CHARS = 900000;
  var MAX_TOTAL_CHARS = 3200000;
  var experiments = [];
  var notice = null;
  var backing = null;

  function browserStorage() {
    return {
      getItem: function (key) {
        return window.localStorage.getItem(key);
      },
      setItem: function (key, value) {
        window.localStorage.setItem(key, value);
      }
    };
  }

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function validSummary(summary) {
    if (!summary) return false;
    if (!isFiniteNumber(summary.duration)) return false;
    if (!isFiniteNumber(summary.objectCount)) return false;
    if (!isFiniteNumber(summary.sampleCount)) return false;
    if (summary.sampleCount < 2) return false;
    if (!isFiniteNumber(summary.maximumSpeed)) return false;
    if (!isFiniteNumber(summary.averageSpeed)) return false;
    if (summary.energyChange != null && !isFiniteNumber(summary.energyChange)) return false;
    return true;
  }

  function validSeries(series) {
    if (!series || !Array.isArray(series.t)) return false;
    if (series.t.length < 2) return false;
    var keys = ["x", "y", "vx", "vy"];
    for (var i = 0; i < keys.length; i++) {
      var list = series[keys[i]];
      if (!Array.isArray(list) || list.length !== series.t.length) return false;
    }
    return true;
  }

  function validExperiment(item) {
    if (!item || typeof item.id !== "string" || !item.id) return false;
    if (typeof item.name !== "string" || !item.name) return false;
    if (!validSummary(item.summary)) return false;
    if (!validSeries(item.series)) return false;
    if (!item.params) return false;
    return true;
  }

  function copyParams(params) {
    var source = params || {};
    return {
      gravity: source.gravity,
      attraction: source.attraction,
      restitution: source.restitution,
      damping: source.damping,
      baseRadius: source.baseRadius,
      fieldCount: source.fieldCount
    };
  }

  function uniqueId(list) {
    var used = {};
    for (var i = 0; i < list.length; i++) used[list[i].id] = true;
    var id = "";
    do {
      id = "exp-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e9).toString(36);
    } while (used[id]);
    return id;
  }

  function serialize(list) {
    return JSON.stringify({ version: VERSION, experiments: list });
  }

  // 先序列化再写入：序列化失败（循环引用、超长）要走错误分支，而不是崩在点击回调里。
  function persist(next) {
    var text = "";
    try {
      text = serialize(next);
    } catch (err) {
      return { ok: false, reason: "invalid" };
    }
    if (text.length > MAX_TOTAL_CHARS) {
      return { ok: false, reason: "full", chars: text.length, limit: MAX_TOTAL_CHARS };
    }
    try {
      backing.setItem(STORAGE_KEY, text);
    } catch (err) {
      return { ok: false, reason: "quota" };
    }
    experiments = next;
    notice = null;
    return { ok: true };
  }

  function load() {
    if (!backing) {
      try {
        backing = browserStorage();
      } catch (err) {
        experiments = [];
        notice = { key: "compare.readFailed" };
        return;
      }
    }
    var raw = null;
    try {
      raw = backing.getItem(STORAGE_KEY);
    } catch (err) {
      experiments = [];
      notice = { key: "compare.readFailed" };
      return;
    }
    if (!raw) {
      experiments = [];
      notice = null;
      return;
    }
    try {
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.experiments)) throw new Error("shape");
      if (data.version !== VERSION) {
        experiments = [];
        notice = { key: "compare.oldFormat" };
        return;
      }
      var kept = [];
      var skipped = 0;
      for (var i = 0; i < data.experiments.length; i++) {
        if (validExperiment(data.experiments[i])) kept.push(data.experiments[i]);
        else skipped += 1;
      }
      experiments = kept;
      notice = skipped ? { key: "compare.partial", vars: { n: skipped } } : null;
    } catch (err) {
      experiments = [];
      notice = { key: "compare.corrupt" };
    }
  }

  function save(draft) {
    if (!draft || !validSummary(draft.summary) || !validSeries(draft.series)) {
      return { ok: false, reason: "invalid" };
    }
    if (experiments.length >= MAX_EXPERIMENTS) {
      return { ok: false, reason: "tooMany", limit: MAX_EXPERIMENTS };
    }
    var stored = {
      id: uniqueId(experiments),
      name: String(draft.name || "").trim(),
      savedAt: new Date().toISOString(),
      mode: draft.mode || "",
      caseId: draft.caseId || null,
      caseNameKey: draft.caseNameKey || null,
      focusObjectId: draft.focusObjectId == null ? null : draft.focusObjectId,
      startedAt: isFiniteNumber(draft.startedAt) ? draft.startedAt : null,
      params: copyParams(draft.params),
      summary: {
        duration: draft.summary.duration,
        objectCount: draft.summary.objectCount,
        sampleCount: draft.summary.sampleCount,
        sampleRate: draft.summary.sampleRate || 0,
        maximumSpeed: draft.summary.maximumSpeed,
        averageSpeed: draft.summary.averageSpeed,
        energyChange: draft.summary.energyChange == null ? null : draft.summary.energyChange
      },
      series: draft.series
    };
    if (!stored.name) return { ok: false, reason: "name" };
    var chars = 0;
    try {
      chars = JSON.stringify(stored).length;
    } catch (err) {
      return { ok: false, reason: "invalid" };
    }
    if (chars > MAX_RECORD_CHARS) {
      return { ok: false, reason: "tooLarge", chars: chars, limit: MAX_RECORD_CHARS };
    }
    var result = persist(experiments.concat([stored]));
    if (!result.ok) return result;
    return { ok: true, experiment: stored };
  }

  function rename(id, name) {
    var nextName = String(name || "").trim();
    if (!nextName) return { ok: false, reason: "name" };
    var next = [];
    var found = null;
    for (var i = 0; i < experiments.length; i++) {
      var item = experiments[i];
      if (item.id !== id) {
        next.push(item);
        continue;
      }
      found = {
        id: item.id,
        name: nextName,
        savedAt: item.savedAt,
        mode: item.mode,
        caseId: item.caseId,
        caseNameKey: item.caseNameKey,
        focusObjectId: item.focusObjectId,
        startedAt: item.startedAt,
        params: item.params,
        summary: item.summary,
        series: item.series
      };
      next.push(found);
    }
    if (!found) return { ok: false, reason: "missing" };
    var result = persist(next);
    if (!result.ok) return result;
    return { ok: true, experiment: found };
  }

  function remove(id) {
    var next = [];
    var removed = null;
    for (var i = 0; i < experiments.length; i++) {
      if (experiments[i].id === id) removed = experiments[i];
      else next.push(experiments[i]);
    }
    if (!removed) return { ok: false, reason: "missing" };
    var result = persist(next);
    if (!result.ok) return result;
    return { ok: true, experiment: removed };
  }

  function usageChars() {
    try {
      return serialize(experiments).length;
    } catch (err) {
      return 0;
    }
  }

  function configureStorage(next) {
    backing = next;
    load();
  }

  load();

  return {
    VERSION: VERSION,
    MAX_EXPERIMENTS: MAX_EXPERIMENTS,
    MAX_RECORD_CHARS: MAX_RECORD_CHARS,
    MAX_TOTAL_CHARS: MAX_TOTAL_CHARS,
    usageChars: usageChars,
    load: load,
    list: function () { return experiments.slice(); },
    notice: function () { return notice; },
    save: save,
    rename: rename,
    remove: remove,
    configureStorage: configureStorage
  };
})();
