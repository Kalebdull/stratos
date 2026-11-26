// Input: keyboard (arrows / WASD, Space, Shift) and a touch stick on phones.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.pressed = new Set();
    this.mouse = { left: false };
    this.enabled = false;
    this.touch = { fire: false, boost: false };
    this.stick = null; // {x,y} in -1..1 while a finger is steering
    this.isTouch = matchMedia('(pointer: coarse)').matches;
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = false; });
    canvas.addEventListener('mousedown', (e) => { if (this.enabled && e.button === 0) this.mouse.left = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // touch stick: put a finger down on the left 60% of the screen and drag
    let tid = null, sx = 0, sy = 0;
    canvas.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) if (tid === null && t.clientX < innerWidth * 0.6) { tid = t.identifier; sx = t.clientX; sy = t.clientY; this.stick = { x: 0, y: 0 }; }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === tid) {
        const c = (v) => Math.max(-1, Math.min(1, v));
        this.stick = { x: c((t.clientX - sx) / 70), y: c((t.clientY - sy) / 70) };
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) if (t.identifier === tid) { tid = null; this.stick = null; } };
    canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
  }
  down(c) { return this.keys.has(c); }
  hit(c) { return this.pressed.has(c); }
  consume() { this.pressed.clear(); }
  enable(on) { this.enabled = on; if (!on) { this.keys.clear(); this.mouse.left = false; this.stick = null; } }
}
