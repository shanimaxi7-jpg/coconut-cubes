// The chat: one place to write or record what happened. The messages are saved with the day, and nothing else
// changes before "לשמור". What each row does is in ../happened.js, and saving it is in ../save-happened.js.
import { DAY_NAMES, SLOTS, shortDate, today, weekday } from '../calc.js';
import { getDay, loadShop, photoUrl, removeFile, state, updateDay, uploadPhoto, uploadVoice } from '../data.js';
import { describeRow } from '../happened.js';
import { canUndo, contextNow, saveRows, undoRows } from '../save-happened.js';
import { askAi, shrinkPhoto } from '../ai.js';
import { nutrition, recipe } from '../meal-view.js';
import { MAX_SECONDS, canRecord, startRecording } from '../voice.js';
import { busy, h, icon, iconButton, saveFailed, screenHead, toast } from '../ui.js';
import { exerciseNumbers, performed } from './exercise.js';
import { askWhatIsLeft } from './left.js';

const slotName = (id) => SLOTS.find((slot) => slot.id === id).name;
const dayTitle = (date) => (date === today() ? 'היום' : `יום ${DAY_NAMES[weekday(date)]}, ${shortDate(date)}`);

// Messages from before had one change each
const rowsOf = ({ id, change, changes }) => changes ?? (change ? [change.kind === 'log' ? { ...change, kind: 'ate', id } : { ...change, id }] : []);

// The rows that were taken off before saving, by the id of the message
const dropped = new Map();
const isDropped = (message, row) => dropped.get(message.id)?.has(row.id) ?? false;

export async function renderChat() {
  const date = today();
  const list = h('div', { class: 'messages', role: 'log', 'aria-label': 'הודעות' });
  const input = h('textarea', { rows: '1', maxlength: '600', placeholder: 'מה קרה?', 'aria-label': 'הודעה' });
  const photoBox = h('div', { hidden: true, class: 'attached' });
  let photo = null;
  let waiting = false;
  let problem = null;

  // Only the messages move. The last one stays in view when the keyboard opens and the list gets shorter.
  let atEnd = true;
  const scrollDown = () => requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
  list.addEventListener('scroll', () => { atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40; }, { passive: true });
  new ResizeObserver(() => { if (atEnd && list.scrollHeight > list.clientHeight) list.scrollTop = list.scrollHeight; }).observe(list);

  let context = null;
  const draw = async () => {
    const { chat } = await getDay(date);
    const rows = chat.flatMap(rowsOf);
    // The rows are described by the days and the kitchen as they are now
    if (rows.length) context = { ...contextNow(await loadShop(), performed), days: new Map(await Promise.all([...new Set(rows.map((row) => row.date))].map(async (day) => [day, await getDay(day)]))) };
    const unanswered = !waiting && chat.at(-1)?.role === 'user';
    list.replaceChildren(...[
      !chat.length && h('div', { class: 'card stack' },
        h('p', {}, 'כתבי או הקליטי מה קרה, גם כמה דברים ביחד. אראה לך מה ישתנה, ורק אחרי שתאשרי הכול יתעדכן. אפשר גם לשאול שאלות.'),
        h('div', { class: 'pills' }, ['אכלתי עכשיו בננה', 'נגמר לי הטופו', 'קניתי 2 חבילות אורז', 'עשיתי ריקוד במקום האימון', 'כמה קלוריות נשארו לי?'].map((text) =>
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
      image, message.text && h('p', {}, message.text), rowsOf(message).length > 0 && proposal(message));
  }

  // ---- What will change ----

  function proposal(message) {
    const rows = rowsOf(message).map((row) => ({ row, ...describe(row) }));
    if (message.status === 'rejected') return h('p', { class: 'small' }, 'בוטל. שום דבר לא השתנה.');
    if (message.status === 'undone') return h('p', { class: 'small' }, 'הוחזר למה שהיה.');
    if (message.status === 'approved') return saved(message);

    const chosen = rows.filter(({ row, isLost }) => !isLost && !isDropped(message, row));
    const act = (button, action) => busy(button, async () => {
      try {
        await action();
      } catch (error) {
        console.error(error);
        saveFailed();
      }
      await draw();
    });
    const approve = h('button', { type: 'button', class: 'btn', disabled: !chosen.length, onClick: () => act(approve, async () => {
      const boxIds = await saveRows({ id: message.id, date }, chosen.map(({ row }) => row), context, (day, undo) => {
        const found = day.chat.find((item) => item.id === message.id);
        Object.assign(found, { status: 'approved', undo, saved: chosen.map(({ title }) => title) });
      });
      toast('נשמר ✓');
      await askWhatIsLeft(boxIds);
    }) }, 'לשמור');
    const reject = h('button', { type: 'button', class: 'btn cancel', onClick: () => act(reject, () => updateDay(date, (day) => { day.chat.find((item) => item.id === message.id).status = 'rejected'; })) }, 'ביטול');
    return h('div', { class: 'proposal stack small-gap' },
      h('ul', { class: 'changes' }, rows.map((item) => changeRow(message, item, rows.length > 1))),
      h('div', { class: 'two' }, approve, reject));
  }

  function changeRow(message, { row, title, note, more, isLost }, canDrop) {
    const off = isDropped(message, row);
    const drop = () => {
      const ids = dropped.get(message.id) ?? new Set();
      if (off) ids.delete(row.id);
      else ids.add(row.id);
      dropped.set(message.id, ids);
      draw();
    };
    const day = row.date !== date && dayTitle(row.date);
    return h('li', { class: off || isLost ? 'off' : '' },
      h('div', { class: 'grow' }, h('span', { class: 'strong' }, title), h('small', {}, off ? 'לא יישמר' : [day, note].filter(Boolean).join(' · ')), !off && more),
      canDrop && !isLost && (off ? h('button', { type: 'button', class: 'btn text', 'aria-label': `להחזיר: ${title}`, onClick: drop }, 'להחזיר') : iconButton('close', `להוריד: ${title}`, drop)));
  }

  function saved(message) {
    const undo = canUndo(message) && h('button', { type: 'button', class: 'btn text', onClick: () => busy(undo, async () => {
      try {
        const isAll = await undoRows({ ...message, date }, (day) => { day.chat.find((item) => item.id === message.id).status = 'undone'; });
        toast(isAll ? 'הוחזר ✓' : 'הוחזר, חוץ ממה ששינית מאז.');
      } catch (error) {
        console.error(error);
        saveFailed();
      }
      await draw();
    }) }, 'להחזיר למה שהיה');
    return h('div', { class: 'proposal' }, h('p', { class: 'done' }, '✓ נשמר'),
      message.saved?.length > 0 && h('p', { class: 'small' }, message.saved.join('\n')), undo);
  }

  function describe(row) {
    if (row.kind === 'meal') {
      return { title: `${slotName(row.slot)}: ${row.meal.name}`, note: 'במקום מה שבתפריט', more: h('details', {}, h('summary', { class: 'small' }, `${nutrition(row.meal)}. לפרטים`), h('div', { class: 'stack small-gap' }, recipe(row.meal))) };
    }
    if (row.kind === 'workout') {
      const { workout } = row;
      return { title: workout.title, note: ['במקום האימון שבתוכנית', workout.minutes && `${workout.minutes} דקות`].filter(Boolean).join(' · '), more: workout.exercises.length > 0 && h('ul', { class: 'list small' }, workout.exercises.map((exercise) => h('li', {}, `${exercise.name}: ${exerciseNumbers(exercise)}`))) };
    }
    return describeRow(row, context.days.get(row.date), state.profile.kitchen, context);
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
      if (answer.changes?.length) Object.assign(reply, { changes: answer.changes.map((change) => ({ ...change, id: crypto.randomUUID() })), status: 'pending' });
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
    screenHead('מה קרה?'),
    list,
    h('form', { class: 'composer', onSubmit: submit }, photoBox,
      h('div', { class: 'composer-row' }, sendButton, input, clock, micButton, iconButton('camera', 'צירוף תמונה', () => picker.click()), picker)));
}
