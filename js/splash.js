// The opening picture, which is part of index.html. It stays for about a second, and longer only
// while the first screen is loading. When the app reloads itself, it goes as soon as it can.
const SHOWN = 1000;
const LONGEST = 5000;
const splash = document.getElementById('splash');
const isReload = Boolean(sessionStorage.getItem('opened'));
sessionStorage.setItem('opened', 'yes');

function close() {
  splash.classList.add('leaving');
  setTimeout(() => splash.remove(), 400);
}

// Without a connection the page below says what is wrong, so the picture never waits for ever
setTimeout(close, Math.max(0, LONGEST - performance.now()));

let isEnding = false;
export function endSplash() {
  if (isEnding) return;
  isEnding = true;
  setTimeout(close, isReload ? 0 : Math.max(0, SHOWN - performance.now()));
}
