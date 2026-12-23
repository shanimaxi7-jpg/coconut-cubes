// Paper confetti over the whole screen for a few seconds. It never blocks a press.
const COLORS = ['var(--teal)', 'var(--sun)', 'var(--mint)', 'var(--green)', '#F08A7B'];
const PIECES = 90;
const SECONDS = 4;

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.setAttribute('aria-hidden', 'true');
  layer.append(...Array.from({ length: PIECES }, (_, index) => {
    const piece = document.createElement('span');
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = COLORS[index % COLORS.length];
    const turn = Math.random() * 1080 - 540;
    piece.animate([
      { transform: 'translate(0, -20px) rotate(0deg)' },
      { transform: `translate(${Math.random() * 160 - 80}px, 105vh) rotate(${turn}deg)` },
    ], { duration: (SECONDS - 1.5 + Math.random()) * 1000, delay: Math.random() * 500, easing: 'cubic-bezier(.2,.6,.6,1)', fill: 'both' });
    return piece;
  }));
  document.body.append(layer);
  setTimeout(() => layer.remove(), SECONDS * 1000);
}
