/*
 * 新添加的小球先停在画布顶部，不进入物理步进。
 * 点中后才放回 world.balls，由现有积分器接管。
 */
var Staging = (function () {
  var pending = [];

  function bind(world) {
    world.readyBalls = pending;
  }

  function layout(world) {
    var margin = 20;
    var x = 24;
    var rowTop = 86;
    for (var i = 0; i < pending.length; i++) {
      var ball = pending[i];
      var radius = ball.radius;
      if (x + radius * 2 > world.width - margin) {
        x = 24;
        rowTop += radius * 2 + 14;
      }
      ball.x = x + radius;
      ball.y = Math.min(rowTop + radius, Math.max(radius + 4, world.height * 0.28));
      ball.vx = 0;
      ball.vy = 0;
      x += radius * 2 + 16;
    }
  }

  function stage(world, rand) {
    var limit = Physics.MAX_BALLS || 40;
    if (world.balls.length + pending.length >= limit) return null;
    var y = Math.max(24, (world.baseRadius || 16) + 12);
    var added = Physics.addBall(world, world.width * 0.5, y, rand || Math.random);
    if (!added) return null;
    var ball = world.balls.pop();
    world.targetCount = world.balls.length;
    ball.vx = 0;
    ball.vy = 0;
    ball.trail = [];
    pending.push(ball);
    bind(world);
    layout(world);
    return ball;
  }

  function release(world, ball) {
    var index = pending.indexOf(ball);
    if (index < 0) return false;
    pending.splice(index, 1);
    ball.vx = 0;
    ball.vy = 0;
    ball.trail = [];
    ball.releasedAt = world.time;
    world.balls.push(ball);
    world.targetCount = world.balls.length;
    world.selectedBallId = ball.id;
    layout(world);
    return true;
  }

  function hit(x, y) {
    for (var i = pending.length - 1; i >= 0; i--) {
      var ball = pending[i];
      var dx = x - ball.x;
      var dy = y - ball.y;
      var reach = ball.radius + 6;
      if (dx * dx + dy * dy <= reach * reach) return ball;
    }
    return null;
  }

  function clear(world) {
    pending.length = 0;
    if (world) bind(world);
  }

  function syncRadius(world) {
    var radius = world.baseRadius;
    for (var i = 0; i < pending.length; i++) {
      pending[i].radius = radius;
      pending[i].mass = Math.max(0.25, Math.PI * radius * radius * 0.01);
    }
    layout(world);
  }

  function list() {
    return pending;
  }

  return {
    bind: bind,
    layout: layout,
    stage: stage,
    release: release,
    hit: hit,
    clear: clear,
    syncRadius: syncRadius,
    list: list
  };
})();
