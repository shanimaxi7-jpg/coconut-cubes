// Pictures of exercises. The ones of the app are in the repository. One that was added from the phone is in
// the private storage of its account, and plan.pictures remembers its path: { exercise id: path }.
import { shrinkPhoto } from './ai.js';
import { photoUrl, removeFile, saveProfile, state, uploadPhoto } from './data.js';
import { busy, h, icon, saveFailed, toast } from './ui.js';

const SIZE = 800;
const LINK_LASTS = 50 * 60_000;
const links = new Map();

const ownPath = (id) => state.profile.workout_plan.pictures?.[id] ?? null;

// The signed link is asked for once, and again before it expires
function linkOf(path) {
  const known = links.get(path);
  if (known && Date.now() - known.at < LINK_LASTS) return known.link;
  const link = photoUrl(path);
  links.set(path, { at: Date.now(), link });
  link.catch(() => links.delete(path));
  return link;
}

const neutral = () => icon('dumbbell');

function ownImage(path, props) {
  const image = h('img', { alt: '', ...props });
  const fail = () => image.replaceWith(neutral());
  image.addEventListener('error', fail);
  linkOf(path).then((url) => { image.src = url; }, fail);
  return image;
}

// For a row: always something, so an exercise without a picture looks right too
export function exerciseThumb(id) {
  if (ownPath(id)) return ownImage(ownPath(id));
  const { image } = state.exercises[id] ?? {};
  return image ? h('img', { src: image, alt: '', loading: 'lazy' }) : neutral();
}

const BIG = { class: 'exercise-picture', width: 512, height: 512 };
export function exercisePicture(id) {
  if (ownPath(id)) return ownImage(ownPath(id), BIG);
  const { image, alt } = state.exercises[id] ?? {};
  return image && h('div', { class: 'stack small-gap' }, h('img', { ...BIG, src: image, alt: '' }), h('p', { class: 'small center' }, `${alt}.`));
}

async function keep(id, path) {
  const { workout_plan: plan } = state.profile;
  const { [id]: old, ...pictures } = plan.pictures ?? {};
  await saveProfile({ workout_plan: { ...plan, pictures: path ? { ...pictures, [id]: path } : pictures } });
  if (old) removeFile(old).catch(console.error);
}

// The picture, and buttons that add, change or remove it
export function pictureEditor(id) {
  const view = h('div', { class: 'stack small-gap' });
  const draw = () => {
    const own = ownPath(id);
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const pick = h('button', { type: 'button', class: 'btn text', onClick: () => input.click() }, icon('camera'), own || state.exercises[id]?.image ? 'להחליף תמונה' : 'להוסיף תמונה');
    input.addEventListener('change', () => {
      const [file] = input.files;
      if (file) busy(pick, async () => {
        let path = null;
        try {
          path = await uploadPhoto(await shrinkPhoto(file, SIZE));
          await keep(id, path);
          toast('התמונה נשמרה ✓');
        } catch (error) {
          console.error(error);
          if (path) removeFile(path).catch(console.error);
          saveFailed('התמונה');
        }
        draw();
      });
    });
    const remove = own && h('button', { type: 'button', class: 'btn text', onClick: () => busy(remove, async () => {
      try { await keep(id, null); } catch (error) { console.error(error); saveFailed(); }
      draw();
    }) }, 'להסיר את התמונה שלי');
    view.replaceChildren(...[exercisePicture(id), h('div', { class: 'swap-row' }, pick, remove), input].filter(Boolean));
  };
  draw();
  return view;
}
