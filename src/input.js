// Input: pointer-lock mouse aim, keyboard, touch sticks.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.pressed = new Set();
    this.mouse = { dx: 0, dy: 0, x: 0.5, y: 0.5, left: false, right: false };
    this.locked = false; this.enabled = false;
    this.touch = { active: false, fire: false, boost: false };
    this.isTouch = matchMedia('(pointer: coarse)').matches;
    const kd = (e) => {
      if (!this.enabled) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    };
    const ku = (e) => this.keys.delete(e.code);
    addEventListener('keydown', kd); addEventListener('keyup', ku);
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; }
      this.mouse.x = e.clientX / innerWidth; this.mouse.y = e.clientY / innerHeight;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.isTouch) this.lock();
      if (e.button === 0) this.mouse.left = true;
      if (e.button === 2) { this.mouse.right = true; this.pressed.add('Mouse2'); }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // touch: drag on the left 65% of the screen steers; buttons handled by the HUD
    let tid = null, tx = 0, ty = 0;
    canvas.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) if (tid === null && t.clientX < innerWidth * 0.65) { tid = t.identifier; tx = t.clientX; ty = t.clientY; }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === tid) { this.mouse.dx += (t.clientX - tx) * 2.2; this.mouse.dy += (t.clientY - ty) * 2.2; tx = t.clientX; ty = t.clientY; }
      e.preventDefault();
    }, { passive: false });
    const tend = (e) => { for (const t of e.changedTouches) if (t.identifier === tid) tid = null; };
    canvas.addEventListener('touchend', tend); canvas.addEventListener('touchcancel', tend);
  }
  down(c) { return this.keys.has(c); }
  hit(c) { return this.pressed.has(c); }
  consume() { const d = { dx: this.mouse.dx, dy: this.mouse.dy }; this.mouse.dx = this.mouse.dy = 0; this.pressed.clear(); return d; }
  enable(on) { this.enabled = on; if (!on) { this.keys.clear(); this.mouse.left = this.mouse.right = false; if (document.pointerLockElement) document.exitPointerLock(); } }
  lock() { if (this.isTouch) return; try { const r = this.canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch (e) { /* needs a click; HUD shows the prompt */ } }
}
