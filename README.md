# PhysicsPlayground

**An interactive 2D physics lab that runs in a single browser tab.** Drop balls, bend gravity with force fields, then *measure* what happened: record a run, compare two runs on the same time axis, and export a standalone HTML report.

No frameworks. No dependencies. No build step. 4,000 lines of plain JavaScript and Canvas.

![MIT](https://img.shields.io/badge/license-MIT-3ee0c5)
![dependencies](https://img.shields.io/badge/dependencies-0-3ee0c5)
![build](https://img.shields.io/badge/build-none-3ee0c5)

<!-- TODO after pushing to GitHub: enable Pages (Settings -> Pages -> main / root),
     then replace the placeholder below with your URL and uncomment the CI badge.

[![test](https://github.com/OWNER/PhysicsPlayground/actions/workflows/test.yml/badge.svg)](https://github.com/OWNER/PhysicsPlayground/actions/workflows/test.yml)
-->

▶ **Live demo** — `https://YOUR-GITHUB-USERNAME.github.io/PhysicsPlayground/`

Or clone it and open `index.html`. There is nothing to install.

---

## Why another physics toy?

Most browser physics demos let you watch balls fall. This one also lets you turn a run into data:

1. **Record** a run at 30 Hz.
2. **Compare** two saved runs on their own simulation clocks, with a delta table.
3. **Export** either raw data (JSON / CSV) or a self-contained HTML report you can send to someone.

That loop — experiment, measure, compare, explain — is the point of the project.

## Features

- **Four modes** — free bounce under gravity, zero gravity, central attraction, and custom force fields.
- **Force fields** — left click adds an attraction field, `Shift` + left click adds a repulsion field. Tune strength and range per field.
- **Live telemetry** — click any ball to see position, velocity, acceleration, kinetic / potential / total energy.
- **Motion chart** — plot X, Y, speed, velocity components, or energy against simulation time.
- **Experiment recorder** — record at 30 Hz, then export JSON or CSV. Recordings stop themselves at 3 minutes so a forgotten tab cannot eat your memory.
- **Compare** — save up to 6 runs locally and overlay their curves. The x axis is each run's own simulated time, joined by real timestamps, never by sample index.
- **HTML report** — export the current run, or the selected saved runs, as one standalone HTML file (charts included, no network needed).
- **Bilingual UI** — Chinese and English, remembered across visits.

## Quick start

Open `index.html` in a browser. Done.

If you prefer a local server (recommended if your browser restricts `file://` storage):

```bash
python -m http.server 8080
# then open http://localhost:8080
```

## How the simulation works

- Fixed timestep of **1/120 s**, driven by `requestAnimationFrame` with an accumulator, so the physics is frame-rate independent.
- Collisions are impulse based: mass comes from the radius, and the restitution slider decides how much energy the contact keeps.
- Balls are clamped inside the canvas every step, and speed is capped, so the solver cannot explode.
- Damping is exponential (`exp(-k·dt)`), not a constant subtraction.
- Attraction and force fields use a **softened** acceleration, capped at a maximum near the centre. This is deliberate: it avoids singularities and keeps the scene stable at the cost of exact Kepler orbits.
- Potential energy is only reported when it is actually meaningful. In custom-field mode, if a ball is close enough that the acceleration cap kicks in, the energy columns are marked unavailable instead of showing a wrong number.

All simulation defaults, in one table:

| Mode | Gravity / attraction | Restitution | Damping | Balls | Radius |
| --- | --- | --- | --- | --- | --- |
| Free bounce | gravity 1100 px/s² | 0.90 | 0.012 | 14 | 18 px |
| Zero gravity | gravity 0 | 0.96 | 0.008 | 16 | 16 px |
| Central attraction | attraction 42 | 0.86 | 0.006 | 12 | 13 px |
| Custom fields | gravity 700 px/s² | 0.90 | 0.012 | 12 | 16 px |

## What gets recorded and saved

- **Sampling**: 30 Hz, i.e. one sample every 4 physics steps. The physics still runs at 120 Hz.
- **In memory**: column-oriented arrays per ball (`t, x, y, vx, vy, ax, ay, ke, pe, te`). 60 s with 14 balls is about 1 MB of JS heap, versus 2900 samples/s and unbounded growth with row objects.
- **Saved to `localStorage`**: a summary, the parameters, and **the focus ball's curve** (`t, x, y, vx, vy`). That curve is everything the compare table and the HTML report actually draw, and it keeps one minute of recording at roughly 45 KB instead of megabytes.
- **Limits**: 3 minutes per recording, 6 saved experiments, 900 KB per experiment and 3.2 MB in total, with a clear message when a limit is hit.
- **Exports**: JSON contains every ball's columns. CSV is one row per sample with `time` measured from the start of that recording. The HTML report embeds the curves as inline canvas drawing code.

## What this is not

- Not a professional physics engine. No rotation, no friction, no constraints, no continuous collision detection.
- Not a precise Kepler solver — attraction is softened and capped near the centre.
- Not a molecular dynamics package: ball collisions are impulse based, not a force field between molecules.
- A scene under gravity settles. With the default damping, free bounce keeps moving for roughly a minute and then comes to rest at the bottom. That is the physics being honest; press **Randomize** or **Reset** to start again.

## Project structure

```text
PhysicsPlayground/
  index.html
  css/style.css
  js/main.js                  animation loop and wiring
  js/physics.js               motion, collisions, scene
  js/forces.js                custom force fields
  js/staging.js               balls waiting to be released
  js/cases.js                 the five experiment presets
  js/i18n.js                  Chinese + English strings
  js/renderer.js              canvas drawing
  js/ui.js                    sidebar and onboarding
  js/analysis/metrics.js      velocity, acceleration, energy
  js/analysis/recorder.js     30 Hz columnar recording, JSON/CSV export
  js/analysis/chart.js        live motion chart
  js/analysis/library.js      saved experiments in localStorage (format v2)
  js/analysis/compare.js      compare table and overlay chart
  js/analysis/report.js       standalone HTML report
  tests/physics.test.js       physics invariants, no dependencies
  docs/playground.png
  LICENSE
  README.md
```

## Tests

No install needed — the tests use only Node's built-in runner, and load the same `physics.js` the browser loads:

```bash
node --test tests/
```

They check the invariants that actually broke during development: presets stayed complete, balls never leave the canvas, extreme sliders stay finite, overlapping max-strength fields produce no `NaN`, shrinking the window keeps every ball inside, and a huge `dt` is clamped instead of teleporting.

## Contributing

Issues and pull requests are welcome. Two ground rules that keep the project what it is:

1. **No runtime dependencies and no build step.** A new feature should work by opening `index.html`.
2. **Every user-visible string goes through `I18n.t()`**, with both a Chinese and an English entry.

## License

MIT — see [LICENSE](LICENSE).

---

## 中文说明

**PhysicsPlayground 是一个在浏览器里运行的交互式二维物理实验台。** 它不只让你看小球掉下来，还让你把一次运动**记下来**：记录一段轨迹、把两次实验放在同一时间轴上比较、导出一份可以单独打开的 HTML 报告。

零框架、零依赖、无需构建，约 4000 行原生 JavaScript 和 Canvas。

### 功能

- **四种模式**：自由弹跳、零重力、中心引力、自定义力场。
- **力场**：左键添加吸引场，`Shift` + 左键添加排斥场，可单独调强度和范围。
- **实时监测**：点选小球查看位置、速度、加速度、动能、势能和总能量。
- **运动曲线**：位置、速率、速度分量和能量随模拟时间变化。
- **实验记录**：30 Hz 采样，可导出 JSON 或 CSV；单次记录 3 分钟自动停止，避免长时间挂机吃掉内存。
- **实验对比**：最多保存 6 条实验，按各自的模拟时间叠加曲线，并给出差值表。
- **HTML 报告**：导出当前记录或勾选的已保存实验，图表内嵌，离线可看。
- **中英双语**：切换后记住选择。

### 快速开始

直接打开 `index.html`，或者启动一个静态服务器：

```bash
python -m http.server 8080
# 打开 http://localhost:8080
```

### 记录与保存

- 物理步长 **1/120 秒**，记录按 **30 Hz** 抽样（每 4 步取一个样本）。
- 内存里按列存每个小球的轨迹；保存到浏览器本地时只保留**焦点小球**的曲线和整体统计，这是对比表和报告真正会画的部分，一分钟记录约 45 KB。
- 上限：单次 3 分钟、6 条实验、单条 900 KB、总量 3.2 MB，超限会给出明确提示。
- 导出：JSON 含所有小球的列；CSV 每行一个样本，`time` 从本次记录开始算起。

### 它与专业物理引擎的差别

- 没有旋转、摩擦和约束，碰撞是冲量式的，不是分子动力学。
- 中心引力与自定义力场在近处都有加速度上限，因此不是精确的开普勒轨道。
- 重力场景最终会落定：默认参数下自由弹跳大约一分钟后静止在底部。这是物理本身的结果，点「随机生成」或「重置场景」即可重新开始。

### 参与

欢迎提 issue 和 PR。两条底线：**不引入运行时依赖和构建步骤**；**所有界面文案都要同时有中英文**。

### 许可证

MIT，见 [LICENSE](LICENSE)。
