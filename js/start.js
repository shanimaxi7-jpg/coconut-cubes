// The first file of the app. It turns on sw.js before anything else is loaded, so all the other
// files come from the same version.
async function turnOnFreshFiles() {
  const { serviceWorker } = navigator;
  if (!serviceWorker) return;
  const ready = new Promise((resolve) => { serviceWorker.addEventListener('controllerchange', resolve, { once: true }); });
  const registration = serviceWorker.register('sw.js', { updateViaCache: 'none' });
  if (serviceWorker.controller) { registration.catch(console.error); return; }
  if ((await registration).active) return;
  await Promise.race([ready, new Promise((resolve) => { setTimeout(resolve, 3000); })]);
}

try {
  await turnOnFreshFiles();
} catch (error) {
  console.error(error);
}
try {
  await import('./app.js');
} catch (error) {
  console.error(error);
  document.getElementById('splash').remove();
  document.getElementById('screen').textContent = 'האפליקציה לא נטענה. בדקי את החיבור לאינטרנט ופתחי אותה שוב.';
}
