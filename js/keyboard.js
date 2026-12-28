// The keyboard of the phone covers the bottom of the page without making the page shorter. Here its height is
// passed to the design, so the panels and the chat stay above it. (css: --keyboard, --visible, --seen-top, .typing)

// Bars of the browser also change the size, and they are never this high
const SMALLEST_KEYBOARD = 120;

export function followKeyboard() {
  const view = window.visualViewport;
  const root = document.documentElement;
  if (!view) return;
  let before = null;
  const update = () => {
    // When the page is zoomed in, less of it is seen also without a keyboard
    const isOpen = view.scale < 1.05 && root.clientHeight - view.height > SMALLEST_KEYBOARD;
    const covered = isOpen ? Math.max(0, Math.round(root.clientHeight - view.height - view.offsetTop)) : 0;
    // An iPhone also pushes the page up to show the field, so the top of what is seen moves down
    const seenTop = isOpen ? Math.max(0, Math.round(view.offsetTop)) : 0;
    const now = `${isOpen} ${covered} ${seenTop} ${Math.round(view.height)}`;
    if (now === before) return;
    before = now;
    root.classList.toggle('typing', isOpen);
    root.style.setProperty('--keyboard', `${covered}px`);
    root.style.setProperty('--seen-top', `${seenTop}px`);
    root.style.setProperty('--visible', isOpen ? `${Math.round(view.height)}px` : '100dvh');
    const field = document.activeElement;
    if (isOpen && field?.matches('.sheet :is(input, textarea)')) field.scrollIntoView({ block: 'nearest' });
  };
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  update();
}

// A frame around the focused control is for whoever moves with a keyboard. After a touch only fields have one.
export function followTouch() {
  const { classList } = document.documentElement;
  addEventListener('pointerdown', () => classList.add('touched'), true);
  addEventListener('keydown', ({ key }) => { if (key === 'Tab' || key.startsWith('Arrow')) classList.remove('touched'); }, true);
}
