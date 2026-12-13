const colors = ['#1684eb', '#27bbf1', '#ff79bd'];
export function drawFlow(ctx, width, height, phase, energy, peak, intensity, impact = 0) {
  ctx.fillStyle = '#070d18';
  ctx.fillRect(0, 0, width, height);
  const cx = width / 2,
    cy = height * 0.41;
  const size = Math.min(width * 0.29, height * 0.25);
  const drive = Math.min(2.2, energy * intensity);
  const hit = Math.min(1.4, impact * intensity);
  const bloom = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 2.2);
  bloom.addColorStop(0, `rgba(17,77,118,${0.18 + energy * 0.24})`);
  bloom.addColorStop(1, 'rgba(7,13,24,0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let line = 0; line < 48; line++) {
    const fraction = line / 47;
    const gradient = ctx.createLinearGradient(cx - size, cy - size, cx + size, cy + size);
    gradient.addColorStop(0, colors[line % 3]);
    gradient.addColorStop(0.55, colors[(line + 1) % 3]);
    gradient.addColorStop(1, colors[(line + 2) % 3]);
    ctx.strokeStyle = gradient;
    ctx.globalAlpha = 0.28 + Math.sin(fraction * Math.PI) * 0.5;
    ctx.lineWidth = line % 7 === 0 ? 2 : 0.9;
    ctx.beginPath();
    for (let point = 0; point <= 160; point++) {
      const angle = (point / 160) * Math.PI * 2;
      const wave =
        Math.sin(angle * 3 + phase + fraction * 5) * (0.12 + drive * 0.22) +
        Math.cos(angle * 5 - phase * 0.83 + fraction * 4) * (0.06 + peak * 0.14 * intensity) +
        Math.sin(angle * 9 + phase * 1.4 + fraction * 6) * hit * 0.065;
      const radius = size * (0.64 + fraction * 0.47) * (1 + wave + drive * 0.25 + hit * 0.15);
      const twist =
        angle + phase * 0.13 + Math.sin(phase * 0.45 + fraction * 5) * (0.25 + drive * 0.13);
      const x = cx + Math.cos(twist) * radius * (1.05 + Math.sin(phase * 0.43) * 0.16);
      const y = cy + Math.sin(twist) * radius * (0.82 + Math.cos(phase * 0.37) * 0.13);
      if (!point) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  // Fine orbiting sparks give the outer field some life without a flashing backdrop.
  for (let particle = 0; particle < 64; particle++) {
    const seed = particle * 2.399963;
    const angle = seed + phase * (0.16 + (particle % 5) * 0.025);
    const orbit = size * (1.15 + (particle % 11) * 0.055 + drive * 0.18);
    const x = cx + Math.cos(angle) * orbit * 1.2;
    const y = cy + Math.sin(angle) * orbit * 0.83;
    ctx.fillStyle = colors[particle % 3];
    ctx.globalAlpha = (0.12 + energy * 0.4 + hit * 0.2) * (0.5 + 0.5 * Math.sin(seed + phase));
    ctx.beginPath();
    ctx.arc(x, y, 0.7 + (particle % 3) * 0.3 + hit * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
