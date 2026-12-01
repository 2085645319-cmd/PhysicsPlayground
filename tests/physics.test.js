/*
 * 物理不变量测试。不依赖浏览器，也不需要安装任何包：
 *   node --test tests/
 * 用 vm 加载浏览器端的脚本，和页面里跑的是同一份代码。
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function loadWorld() {
  const sandbox = { Math, Number, JSON, console };
  vm.createContext(sandbox);
  for (const file of ["js/forces.js", "js/physics.js"]) {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    vm.runInContext(source, sandbox, { filename: file });
  }
  return sandbox;
}

function makeWorld(Physics, mode, width, height) {
  const world = Physics.createWorld();
  Physics.resize(world, width || 1024, height || 640);
  Physics.applyPreset(world, mode);
  return world;
}

function stepFor(Physics, world, seconds) {
  const dt = 1 / 120;
  const steps = Math.round(seconds * 120);
  for (let i = 0; i < steps; i++) Physics.step(world, dt);
}

function eachBall(world, visit) {
  for (let i = 0; i < world.balls.length; i++) visit(world.balls[i], i);
}

test("every mode has a complete preset", () => {
  const { Physics } = loadWorld();
  const fields = [
    "gravity", "attraction", "restitution", "damping",
    "radius", "count", "trail", "trailLength", "seed", "pattern",
  ];
  for (const mode of ["bounce", "zero", "attract", "fields"]) {
    const preset = Physics.PRESETS[mode];
    assert.ok(preset, "missing preset: " + mode);
    for (const field of fields) {
      assert.ok(preset[field] !== undefined, mode + " is missing " + field);
    }
  }
});

test("a preset spawns the requested number of balls inside the canvas", () => {
  const { Physics } = loadWorld();
  for (const mode of ["bounce", "zero", "attract", "fields"]) {
    const world = makeWorld(Physics, mode);
    assert.ok(world.balls.length > 0, mode + " spawned no balls");
    eachBall(world, (ball) => {
      assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.y), mode + " has a non-finite position");
      assert.ok(ball.x >= ball.radius - 1 && ball.x <= world.width - ball.radius + 1, mode + " ball escaped horizontally");
      assert.ok(ball.y >= ball.radius - 1 && ball.y <= world.height - ball.radius + 1, mode + " ball escaped vertically");
    });
  }
});

test("extreme parameters stay finite and inside the canvas for two minutes", () => {
  const { Physics } = loadWorld();
  const world = makeWorld(Physics, "bounce");
  Physics.setParams(world, { gravity: 2500, restitution: 1, damping: 0, baseRadius: 8, trailLength: 90 });
  Physics.setCount(world, 40, () => 0.5);
  stepFor(Physics, world, 120);
  eachBall(world, (ball) => {
    assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.y), "non-finite position");
    assert.ok(Number.isFinite(ball.vx) && Number.isFinite(ball.vy), "non-finite velocity");
    assert.ok(ball.x >= ball.radius - 1 && ball.x <= world.width - ball.radius + 1, "ball escaped horizontally");
    assert.ok(ball.y >= ball.radius - 1 && ball.y <= world.height - ball.radius + 1, "ball escaped vertically");
    assert.ok(Math.hypot(ball.vx, ball.vy) <= Physics.PRESETS.bounce.gravity * 4, "speed blew up");
  });
});

test("overlapping maximum-strength fields never produce NaN", () => {
  const { Physics, Forces } = loadWorld();
  const world = makeWorld(Physics, "fields");
  Physics.setParams(world, { gravity: 2500, restitution: 1, damping: 0 });
  Physics.setCount(world, 40, () => 0.5);
  for (let i = 0; i < 24; i++) {
    Forces.addField(world, 100 + (i % 6) * 140, 120 + Math.floor(i / 6) * 140, i % 2 ? "repulsion" : "attraction");
    Forces.selectField(world, i);
    Forces.setSelectedParams(world, 200, 400);
  }
  stepFor(Physics, world, 30);
  eachBall(world, (ball) => {
    assert.ok(Number.isFinite(ball.x) && Number.isFinite(ball.y), "field produced a non-finite position");
    assert.ok(ball.x >= ball.radius - 1 && ball.x <= world.width - ball.radius + 1, "field pushed a ball out");
  });
});

test("shrinking the canvas keeps every ball inside", () => {
  const { Physics } = loadWorld();
  const world = makeWorld(Physics, "zero", 1400, 900);
  Physics.setCount(world, 40, () => 0.5);
  stepFor(Physics, world, 10);
  Physics.resize(world, 340, 300);
  eachBall(world, (ball) => {
    assert.ok(ball.x >= 0 && ball.x <= 340, "ball left the shrunken canvas");
    assert.ok(ball.y >= 0 && ball.y <= 300, "ball left the shrunken canvas");
    assert.ok(ball.radius <= 150, "ball radius did not shrink with the canvas");
  });
});

test("a huge dt is clamped instead of teleporting the balls", () => {
  const { Physics } = loadWorld();
  const world = makeWorld(Physics, "bounce");
  const before = world.balls.map((ball) => ({ x: ball.x, y: ball.y }));
  Physics.step(world, 5);
  eachBall(world, (ball, index) => {
    const moved = Math.hypot(ball.x - before[index].x, ball.y - before[index].y);
    assert.ok(moved < world.width, "one step of 5 s moved a ball across the whole canvas");
  });
});

test("mode switching resets the clock and rebuilds the scene", () => {
  const { Physics } = loadWorld();
  const world = makeWorld(Physics, "bounce");
  stepFor(Physics, world, 3);
  Physics.applyPreset(world, "attract");
  assert.strictEqual(world.mode, "attract");
  assert.strictEqual(world.gravity, 0);
  assert.ok(world.attraction > 0, "attract mode has no attraction");
  assert.ok(world.time < 1e-9, "the clock was not reset");
});
