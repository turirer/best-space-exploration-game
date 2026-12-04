// Keyboard and mouse for VOIDCART. Held keys are a set the loop polls each
// frame; one-shot presses queue up so a tap between frames is never lost.
// The mouse reports in logical 1280x720 coordinates, whatever the window.

export function createInput(canvas, view) {
  const held = new Set();
  const pressed = [];
  const mouse = { x: 0, y: 0, down: false, clicked: false, wheel: 0, dragX: 0, dragY: 0 };
  let lastX = 0;
  let lastY = 0;

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    const px = (event.clientX - rect.left) * (canvas.width / rect.width);
    const py = (event.clientY - rect.top) * (canvas.height / rect.height);
    mouse.x = (px - view.x) / view.scale;
    mouse.y = (py - view.y) / view.scale;
  }

  window.addEventListener('keydown', (event) => {
    if (!event.repeat) pressed.push(event.code);
    held.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointermove', (event) => {
    toLogical(event);
    if (mouse.down) {
      mouse.dragX += mouse.x - lastX;
      mouse.dragY += mouse.y - lastY;
    }
    lastX = mouse.x;
    lastY = mouse.y;
  });
  canvas.addEventListener('pointerdown', (event) => {
    toLogical(event);
    mouse.down = true;
    mouse.clicked = true;
    lastX = mouse.x;
    lastY = mouse.y;
  });
  window.addEventListener('pointerup', () => {
    mouse.down = false;
  });
  canvas.addEventListener('wheel', (event) => {
    mouse.wheel += Math.sign(event.deltaY);
    event.preventDefault();
  }, { passive: false });

  return {
    held,
    mouse,
    isDown(code) {
      return held.has(code);
    },
    takePressed() {
      const out = [...pressed];
      pressed.length = 0;
      return out;
    },
    takeClick() {
      const was = mouse.clicked;
      mouse.clicked = false;
      return was;
    },
    takeWheel() {
      const w = mouse.wheel;
      mouse.wheel = 0;
      return w;
    },
    takeDrag() {
      const d = { x: mouse.dragX, y: mouse.dragY };
      mouse.dragX = 0;
      mouse.dragY = 0;
      return d;
    },
    moveVector() {
      let x = 0;
      let y = 0;
      if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) x += 1;
      if (held.has('KeyW') || held.has('ArrowUp')) y -= 1;
      if (held.has('KeyS') || held.has('ArrowDown')) y += 1;
      return { x, y };
    },
  };
}
