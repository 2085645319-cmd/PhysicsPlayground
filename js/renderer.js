/*
 * 只读取世界状态并绘制，不修改速度、位置或模式。
 */
var Renderer = (function () {
  function rgba(color, alpha) {
    return "rgba(" + color.r + "," + color.g + "," + color.b + "," + alpha + ")";
  }

  function drawBackground(ctx, world) {
    var width = world.width;
    var height = world.height;
    var backdrop = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      Math.min(width, height) * 0.12,
      width * 0.5,
      height * 0.55,
      Math.max(width, height) * 0.72
    );
    backdrop.addColorStop(0, "#141c2e");
    backdrop.addColorStop(1, "#070b14");
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = "rgba(168, 196, 230, 0.045)";
    ctx.lineWidth = 1;
    var gap = 40;
    ctx.beginPath();
    for (var x = gap; x < width; x += gap) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (var y = gap; y < height; y += gap) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawAttractor(ctx, world) {
    if (world.mode !== "attract") return;
    var x = world.centerX;
    var y = world.centerY;
    var glow = ctx.createRadialGradient(x, y, 0, x, y, 110);
    glow.addColorStop(0, "rgba(62, 224, 197, 0.18)");
    glow.addColorStop(0.45, "rgba(62, 224, 197, 0.05)");
    glow.addColorStop(1, "rgba(62, 224, 197, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 110, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(62, 224, 197, 0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(236, 253, 248, 0.92)";
    ctx.fill();
  }

  function drawTrails(ctx, world) {
    if (!world.trailEnabled) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    var balls = world.balls;
    for (var i = 0; i < balls.length; i++) {
      var trail = balls[i].trail;
      var count = trail.length;
      if (count < 2) continue;
      var color = balls[i].color;
      var radius = balls[i].radius;
      for (var p = 1; p < count; p++) {
        var fade = p / (count - 1);
        ctx.beginPath();
        ctx.moveTo(trail[p - 1].x, trail[p - 1].y);
        ctx.lineTo(trail[p].x, trail[p].y);
        ctx.strokeStyle = rgba(color, fade * 0.38);
        ctx.lineWidth = Math.max(1.1, radius * 0.34 * fade);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBall(ctx, world, ball) {
    var x = ball.x;
    var y = ball.y;
    var radius = ball.radius;
    var color = ball.color;

    ctx.beginPath();
    ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
    ctx.fillStyle = rgba(color, 0.13);
    ctx.fill();

    var shade = ctx.createRadialGradient(
      x - radius * 0.34,
      y - radius * 0.38,
      radius * 0.08,
      x,
      y,
      radius
    );
    shade.addColorStop(0, "rgba(255,255,255,0.92)");
    shade.addColorStop(0.18, rgba(color, 1));
    shade.addColorStop(0.72, rgba(color, 0.96));
    shade.addColorStop(1, "rgba(8, 12, 24, 0.45)");
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = shade;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, radius - 0.6), 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.lineWidth = 1;
    ctx.stroke();
    if (ball.id != null && ball.id === world.selectedBallId) {
      ctx.beginPath();
      ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(62, 224, 197, 0.9)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawForceFields(ctx, world) {
    if (world.mode !== "fields" || !world.fields) return;
    var fields = world.fields;
    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      var selected = i === world.selectedField;
      var color = field.type === "repulsion" ? "251, 146, 60" : "96, 165, 250";
      ctx.beginPath();
      ctx.arc(field.x, field.y, field.radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + color + "," + (selected ? "0.09" : "0.045") + ")";
      ctx.fill();
      ctx.lineWidth = selected ? 1.75 : 1;
      ctx.strokeStyle = "rgba(" + color + "," + (selected ? "0.78" : "0.4") + ")";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(field.x, field.y, selected ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + color + ",0.95)";
      ctx.fill();
    }
  }

  function drawReady(ctx, world) {
    var balls = world.readyBalls;
    if (!balls || !balls.length) return;
    for (var i = 0; i < balls.length; i++) {
      var ball = balls[i];
      drawBall(ctx, world, ball);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius + 7, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(253, 224, 138, 0.95)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  function draw(ctx, world) {
    drawBackground(ctx, world);
    drawAttractor(ctx, world);
    drawForceFields(ctx, world);
    drawTrails(ctx, world);
    var balls = world.balls;
    for (var i = 0; i < balls.length; i++) drawBall(ctx, world, balls[i]);
    drawReady(ctx, world);

    ctx.strokeStyle = "rgba(148, 180, 214, 0.14)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, Math.max(0, world.width - 1), Math.max(0, world.height - 1));
  }

  return { draw: draw };
})();
