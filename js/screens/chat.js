// The chat. The messages are saved with the day. A change enters the plan only after "אישור".
import { DAY_NAMES, SLOTS, addEntry, shortDate, sumItems, today, weekday } from '../calc.js';
import { addMeal, getDay, photoUrl, removeFile, setMeal, setWorkout, state, updateDay, uploadPhoto, uploadVoice } from '../data.js';
import { askAi, shrinkPhoto } from '../ai.js';
import { nutrition, recipe } from '../meal-view.js';
import { MAX_SECONDS, canRecord, startRecording } from '../voice.js';
import { busy, h, icon, iconButton, saveFailed, screenHead, toast } from '../ui.js';
import { boxText, hasBox, linkClear } from '../from-fridge.js';
import { exerciseNumbers } from './exercise.js';
import { takeBoxes } from './log.js';

const slotName = (id) => SLOTS.find((slot) => slot.id === id).name;
const dayTitle = (date) => (date === today() ? 'היום' : `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`);

export async function renderChat() {
  const date = today();
  const list = h('div', { class: 'messages', role: 'log', 'aria-label': 'הודעות' });
  const input = h('textarea', { rows: '1', maxlength: '600', placeholder: 'כתבי הודעה...', 'aria-label': 'הודעה' });
  const photoBox = h('div', { hidden: true, class: 'attached' });
  let photo = null;
  let waiting = false;
  let problem = null;

  const scrollDown = () => requestAnimationFrame(() => scrollTo(0, document.body.scrollHeight));

  const draw = async () => {
    const { chat } = await getDay(date);
    const unanswered = !waiting && chat.at(-1)?.role === 'user';
    list.replaceChildren(...[
      !chat.length && h('div', { class: 'card stack' },
        h('p', {}, 'אפשר לשאול אותי על היום שלך, לבקש שינוי בתפריט או באימון, או לספר מה אכלת. למשל:'),
        h('div', { class: 'pills' }, ['כמה קלוריות נשארו לי?', 'תחליף לי את ארוחת הערב', 'אכלתי עכשיו בננה'].map((text) =>
          h('button', { type: 'button', class: 'pill', onClick: () => send(text) }, text)))),
      ...chat.map((message) => bubble(message)),
      waiting && h('p', { class: 'bubble ai', role: 'status' }, 'רגע, חושב...'),
      unanswered && h('div', { class: 'card stack' },
        h('p', { class: 'error-text', role: 'alert' }, problem ?? 'עוד לא קיבלת תשובה להודעה האחרונה.'),
        h('button', { type: 'button', class: 'btn second', onClick: () => ask(chat.at(-1)) }, 'ניסיון נוסף'),
        h('a', { class: 'btn text', href: '#today' }, 'לרישום אוכל ב"היום שלי"')),
    ].filter(Boolean));
  };

  function bubble(message) {
    const image = message.photo_path && h('img', { class: 'photo', alt: 'התמונה ששלחת' });
    if (image) photoUrl(message.photo_path).then((url) => { image.src = url; }, () => image.remove());
    return h('div', { class: message.role === 'user' ? 'bubble mine' : 'bubble ai' },
      h('span', { class: 'sr-only' }, message.role === 'user' ? 'אני:' : 'העוזר:'),
      image, message.text && h('p', {}, message.text), message.change && proposal(message));
  }

  function proposal(message) {
    const { change } = message;
    if (message.status === 'approved') return h('p', { class: 'done' }, '✓ אושר ונכנס');
    if (message.status === 'rejected') return h('p', { class: 'small' }, 'בוטל. שום דבר לא השתנה.');
    const decide = (button, status) => busy(button, async () => {
      try {
        if (status === 'approved') await apply(message);
        await updateDay(date, (day) => { day.chat.find((item) => item.id === message.id).status = status; });
        if (status === 'approved') toast('נכנס ✓');
      } catch (error) {
        console.error(error);
        saveFailed();
      }
      await draw();
    });
    const approve = h('button', { type: 'button', class: 'btn', onClick: () => decide(approve, 'approved') }, 'אישור');
    const reject = h('button', { type: 'button', class: 'btn cancel', onClick: () => decide(reject, 'rejected') }, 'ביטול');
    return h('div', { class: 'proposal stack small-gap' }, describe(change), h('div', { class: 'two' }, approve, reject));
  }

  function describe({ kind, date: day, slot, meal, items, workout }) {
    if (kind === 'meal') {
      return [h('h3', {}, `${slotName(slot)}, ${dayTitle(day)}`), h('p', { class: 'strong' }, meal.name),
        h('details', {}, h('summary', { class: 'small' }, `${nutrition(meal)}. לפרטים`), h('div', { class: 'stack small-gap' }, recipe(meal)))];
    }
    if (kind === 'log') {
      return [h('h3', {}, `רישום ל${slotName(slot)}, היום`),
        h('ul', { class: 'list' }, items.map((item) => h('li', {}, `${[item.name, item.amount].filter(Boolean).join(', ')}: ${nutrition(item)}`))),
        h('p', {}, `סך הכול: ${nutrition(sumItems(items))} `, h('span', { class: 'tag' }, 'הערכה')),
        hasBox(linkClear(items, state.profile.kitchen)) && h('p', { class: 'small' }, `יירד מהמקרר: ${linkClear(items, state.profile.kitchen).filter(({ box }) => box).map(({ box }) => boxText(box)).join(', ')}.`),
        h('p', { class: 'small' }, `הרישום יבוא במקום ההצעה שבתפריט ל${slotName(slot)}.`)];
    }
    return [h('h3', {}, `${workout.title}, ${dayTitle(day)}`),
      workout.exercises.length > 0 && h('ul', { class: 'list' }, workout.exercises.map((exercise) => h('li', {}, `${exercise.name}: ${exerciseNumbers(exercise)}`))),
      workout.minutes && h('p', {}, `${workout.minutes} דקות`)];
  }

  // The id of the message is the id of the entry, so approving twice cannot log the food twice
  async function apply({ id, change }) {
    if (change.date < today()) throw new Error('The day of this change is over');
    if (change.kind === 'meal') return setMeal(change.date, change.slot, await addMeal(change.slot, change.meal));
    if (change.kind === 'workout') return setWorkout(change.date, change.workout);
    const items = linkClear(change.items, state.profile.kitchen);
    let isNew = false;
    await updateDay(change.date, (day) => {
      isNew = !day.food_log.some((entry) => entry.id === id);
      if (!isNew) return;
      day.food_log = addEntry(day.food_log, {
        id, slot: change.slot, items, source: 'text', place: 'home', estimated: true, photo_path: null, time: new Date().toISOString(),
      });
    });
    if (isNew && hasBox(items)) await takeBoxes([], items);
    return undefined;
  }

  // The message is saved before the question is sent, so it is never lost
  async function send(text, photoPath = null) {
    if (waiting || (!text && !photoPath)) return false;
    const message = { id: crypto.randomUUID(), role: 'user', text, photo_path: photoPath, time: new Date().toISOString() };
    try {
      await updateDay(date, (day) => { if (!day.chat.some((item) => item.id === message.id)) day.chat.push(message); });
    } catch (error) {
      console.error(error);
      saveFailed('ההודעה');
      return false;
    }
    ask(message);
    return true;
  }

  async function ask(message) {
    if (waiting) return;
    waiting = true;
    problem = null;
    await draw();
    scrollDown();
    try {
      const answer = await askAi('chat', { text: message.text, photo_path: message.photo_path });
      const reply = { id: crypto.randomUUID(), role: 'ai', text: answer.text, time: new Date().toISOString() };
      if (answer.proposed_change) Object.assign(reply, { change: answer.proposed_change, status: 'pending' });
      await updateDay(date, (day) => { if (!day.chat.some((item) => item.id === reply.id)) day.chat.push(reply); });
    } catch (error) {
      console.error(error);
      problem = error.message === 'conflict' || !/[א-ת]/.test(error.message) ? 'התשובה לא נשמרה. אפשר לנסות שוב.' : error.message;
    }
    waiting = false;
    await draw();
    if (list.isConnected) scrollDown();
  }

  // ---- The writing row ----

  const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight + 2, 140)}px`; };
  input.addEventListener('input', grow);

  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onChange: async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    try {
      photo = await shrinkPhoto(file);
      const preview = h('img', { alt: 'התמונה שצירפת', src: URL.createObjectURL(photo) });
      photoBox.replaceChildren(preview, iconButton('close', 'הסרת התמונה', clearPhoto));
      photoBox.hidden = false;
    } catch {
      toast('לא הצלחתי לפתוח את התמונה. אפשר לנסות תמונה אחרת.', true);
    }
  } });
  const clearPhoto = () => {
    URL.revokeObjectURL(photoBox.querySelector('img')?.src);
    photo = null;
    photoBox.hidden = true;
    photoBox.replaceChildren();
  };

  const sendButton = h('button', { type: 'submit', class: 'icon-btn send', 'aria-label': 'שליחה', title: 'שליחה' }, icon('send'));
  const submit = (event) => {
    event.preventDefault();
    if (waiting) { toast('רגע, אני עוד עונה להודעה הקודמת.'); return; }
    busy(sendButton, async () => {
      let path = null;
      if (photo) {
        try {
          path = await uploadPhoto(photo);
        } catch (error) {
          console.error(error);
          saveFailed('התמונה');
          return;
        }
      }
      if (await send(input.value.trim(), path)) {
        input.value = '';
        grow();
        clearPhoto();
      } else if (path) removeFile(path);
    });
  };

  // ---- Voice ----

  let recording = null;
  let timer = null;
  const clock = h('span', { class: 'clock', role: 'timer', hidden: true });
  const micButton = iconButton('mic', 'הקלטה', () => busy(micButton, () => (recording ? finishRecording() : beginRecording())));
  const setMic = (on) => {
    micButton.classList.toggle('recording', on);
    micButton.setAttribute('aria-label', on ? 'סיום ההקלטה' : 'הקלטה');
    clock.hidden = !on;
  };

  async function beginRecording() {
    if (!canRecord()) { toast('אי אפשר להקליט במכשיר הזה. אפשר לכתוב.', true); return; }
    try {
      recording = await startRecording();
    } catch {
      toast('אין גישה למיקרופון. אפשר לאשר אותה בהגדרות הטלפון, או לכתוב.', true);
      return;
    }
    let seconds = 0;
    clock.textContent = '0:00';
    setMic(true);
    timer = setInterval(() => {
      seconds += 1;
      clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      // Leaving the screen also turns the microphone off
      if (!micButton.isConnected) { clearInterval(timer); recording.cancel(); recording = null; }
      else if (seconds >= MAX_SECONDS) busy(micButton, finishRecording);
    }, 1000);
  }

  async function finishRecording() {
    clearInterval(timer);
    const current = recording;
    recording = null;
    setMic(false);
    const placeholder = input.placeholder;
    input.placeholder = 'רגע, מתמלל...';
    let path = null;
    try {
      path = await uploadVoice(await current.stop());
      const { text } = await askAi('transcribe', { voice_path: path });
      if (!text) toast('לא שמעתי דיבור ברור. אפשר להקליט שוב או לכתוב.', true);
      else {
        input.value = [input.value.trim(), text].filter(Boolean).join(' ').slice(0, 600);
        grow();
        input.focus();
      }
    } catch (error) {
      console.error(error);
      toast('ההקלטה לא הפכה לטקסט. אפשר לנסות שוב או לכתוב.', true);
    } finally {
      input.placeholder = placeholder;
      if (path) removeFile(path);
    }
  }

  await draw();
  if ((await getDay(date)).chat.length) scrollDown();
  return h('div', { class: 'screen chat' },
    screenHead('צ׳אט'),
    list,
    h('form', { class: 'composer', onSubmit: submit }, photoBox,
      h('div', { class: 'composer-row' }, sendButton, input, clock, micButton, iconButton('camera', 'צירוף תמונה', () => picker.click()), picker)));
}
