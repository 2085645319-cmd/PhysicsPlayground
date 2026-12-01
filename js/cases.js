/*
 * 实验案例只切换现有模式、参数和初始状态。
 * 不改积分、碰撞、采样或能量公式。
 */
var Cases = (function () {
  var activeId = null;

  var catalog = [
    {
      id: "bounce",
      mode: "bounce",
      preset: true,
      chart: "y",
      select: "first",
      nameKey: "case.bounce.name",
      goalKey: "case.bounce.goal",
      principleKey: "case.bounce.principle",
      watchKey: "case.bounce.watch",
      limitKey: "case.bounce.limit",
      hintKey: "case.bounce.hint"
    },
    {
      id: "zero",
      mode: "zero",
      preset: true,
      chart: "speed",
      select: "first",
      nameKey: "case.zero.name",
      goalKey: "case.zero.goal",
      principleKey: "case.zero.principle",
      watchKey: "case.zero.watch",
      limitKey: "case.zero.limit",
      hintKey: "case.zero.hint"
    },
    {
      id: "attract",
      mode: "attract",
      preset: true,
      chart: "speed",
      select: "first",
      nameKey: "case.attract.name",
      goalKey: "case.attract.goal",
      principleKey: "case.attract.principle",
      watchKey: "case.attract.watch",
      limitKey: "case.attract.limit",
      hintKey: "case.attract.hint"
    },
    {
      id: "collision",
      mode: "zero",
      preset: false,
      chart: "vx",
      select: "first",
      params: { restitution: 1, damping: 0, baseRadius: 18 },
      trailLength: 48,
      nameKey: "case.collision.name",
      goalKey: "case.collision.goal",
      principleKey: "case.collision.principle",
      watchKey: "case.collision.watch",
      limitKey: "case.collision.limit",
      hintKey: "case.collision.hint",
      balls: collisionBalls
    },
    {
      id: "explore",
      mode: "bounce",
      preset: true,
      chart: "speed",
      select: "none",
      nameKey: "case.explore.name",
      goalKey: "case.explore.goal",
      principleKey: "case.explore.principle",
      watchKey: "case.explore.watch",
      limitKey: "case.explore.limit",
      hintKey: "case.explore.hint"
    }
  ];

  function find(id) {
    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].id === id) return catalog[i];
    }
    return null;
  }

  function collisionBalls(world) {
    var cx = world.centerX;
    var cy = world.centerY;
    var hx = Math.min(170, Math.max(80, world.width * 0.2));
    var hy = Math.min(110, Math.max(64, world.height * 0.16));
    return [
      { x: cx - hx, y: cy, vx: 200, vy: 0 },
      { x: cx - hx + 96, y: cy, vx: -200, vy: 0 },
      { x: cx + hx * 0.42, y: cy - hy, vx: 0, vy: 170 },
      { x: cx + hx * 0.42, y: cy + hy, vx: 0, vy: -170 }
    ];
  }

  function place(world, spec) {
    var radius = world.baseRadius;
    var x = Math.max(radius + 2, Math.min(world.width - radius - 2, spec.x));
    var y = Math.max(radius + 2, Math.min(world.height - radius - 2, spec.y));
    if (!Physics.addBall(world, x, y, function () { return 0.5; })) return null;
    var ball = world.balls[world.balls.length - 1];
    ball.vx = spec.vx;
    ball.vy = spec.vy;
    ball.trail = [];
    return ball;
  }

  function apply(world, id) {
    var item = find(id);
    if (!item) return null;
    if (typeof Staging !== "undefined") Staging.clear(world);
    Physics.applyPreset(world, item.mode);
    if (!item.preset) {
      Physics.clearBalls(world);
      if (item.params) Physics.setParams(world, item.params);
      if (item.trailLength) world.trailLength = item.trailLength;
      var specs = item.balls(world);
      for (var i = 0; i < specs.length; i++) place(world, specs[i]);
      world.targetCount = world.balls.length;
    }
    activeId = item.id;
    var selectedId = null;
    if (item.select === "first" && world.balls.length) selectedId = world.balls[0].id;
    return {
      id: item.id,
      chart: item.chart,
      selectedId: selectedId,
      hintKey: item.hintKey
    };
  }

  function active() {
    return activeId;
  }

  function deactivate() {
    activeId = null;
  }

  return {
    catalog: function () { return catalog; },
    find: find,
    apply: apply,
    active: active,
    deactivate: deactivate
  };
})();
