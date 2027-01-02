import { LOGIN_EMAIL, invite, isCoco } from '../account.js';
import { replacePassword, supabase } from '../supabase.js';
import { goalsFromStart, today } from '../calc.js';
import { saveProfile, saveWeight, state } from '../data.js';
import { renderSetup } from './setup.js';
import { busy, field, h, iconButton, numberInput, readNumber, saveFailed } from '../ui.js';

const logo = () => h('div', { class: 'brand' },
  h('img', { class: 'logo', src: 'images/logo.png', width: '640', height: '649', alt: '' }), h('h1', {}, 'קוקוס וקוביות'));

const withEye = (input) => {
  const eye = iconButton('eye', 'הצגת הסיסמה', () => {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    eye.setAttribute('aria-label', reveal ? 'הסתרת הסיסמה' : 'הצגת הסיסמה');
  });
  return h('div', { class: 'with-eye' }, input, eye);
};

let isInviteOver = false;
export const renderLogin = () => (invite && !isInviteOver ? renderInvite() : renderPassword());

// The first time: she chooses a password, and the link stops working
function renderInvite() {
  const error = h('p', { class: 'error-text', role: 'alert', hidden: true });
  const input = h('input', { type: 'password', autocomplete: 'new-password', required: true, minlength: '8', maxlength: '72', dir: 'auto' });
  const passwordField = field('סיסמה חדשה', h('div', { class: 'with-eye' }), 'לפחות 8 תווים. כדאי לשמור אותה, כי אין איפוס במייל.', input);
  passwordField.querySelector('.with-eye').replaceWith(withEye(input));
  passwordField.append(error);
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה וכניסה');
  const view = h('div', { class: 'login' });
  const over = () => {
    isInviteOver = true;
    history.replaceState(null, '', location.pathname);
  };
  const submit = (event) => {
    event.preventDefault();
    busy(button, async () => {
      error.hidden = true;
      const problem = await replacePassword(LOGIN_EMAIL, invite, input.value);
      if (problem?.code === 'invalid_credentials') {
        over();
        view.replaceWith(renderPassword('הקישור הזה כבר נוצל. אפשר להיכנס עם הסיסמה שבחרת.'));
        return;
      }
      if (problem) {
        error.textContent = problem.code === 'weak_password' ? 'הסיסמה קלה מדי לניחוש. נסי אחרת.' : 'הסיסמה עוד לא נשמרה. בדקי את החיבור לאינטרנט ונסי שוב.';
        error.hidden = false;
        return;
      }
      over();
      const result = await supabase.auth.signInWithPassword({ email: LOGIN_EMAIL, password: input.value });
      if (result.error) view.replaceWith(renderPassword('הסיסמה נשמרה. אפשר להיכנס איתה.'));
    });
  };
  view.append(logo(), h('form', { class: 'card stack', onSubmit: submit }, h('h2', { class: 'center' }, 'ברוכה הבאה'),
    h('p', {}, 'זו האפליקציה שלך, עם נתונים שרק את רואה. מתחילים בבחירת סיסמה.'), passwordField, button));
  return view;
}

function renderPassword(note = null) {
  const error = h('p', { class: 'error-text', role: 'alert', hidden: true });
  const input = h('input', { type: 'password', autocomplete: 'current-password', required: true, dir: 'auto' });
  const passwordField = field('סיסמה', input);
  passwordField.append(withEye(input), error);
  const button = h('button', { type: 'submit', class: 'btn' }, 'כניסה');

  const submit = (event) => {
    event.preventDefault();
    busy(button, async () => {
      error.hidden = true;
      const result = await supabase.auth.signInWithPassword({ email: LOGIN_EMAIL, password: input.value });
      if (!result.error) return;
      const messages = { invalid_credentials: 'הסיסמה לא נכונה. נסי שוב.', over_request_rate_limit: 'היו יותר מדי ניסיונות. נסי שוב בעוד כמה דקות.' };
      error.textContent = messages[result.error.code] ?? 'הכניסה לא הצליחה. בדקי את החיבור לאינטרנט ונסי שוב.';
      error.hidden = false;
      input.focus();
    });
  };
  return h('div', { class: 'login' }, logo(),
    h('form', { class: 'card stack', onSubmit: submit }, h('h2', { class: 'center' }, 'הכניסה לאפליקציה'), note && h('p', {}, note), passwordField, button));
}

export function renderFirstWeight(onDone) {
  if (!state.profile) {
    return h('div', { class: 'login' }, logo(), h('p', { class: 'card center' }, 'החשבון עדיין לא הוגדר. צריך להשלים את ההגדרה במסד הנתונים.'));
  }
  if (isCoco) return h('div', { class: 'login' }, logo(), renderSetup(onDone));
  const input = numberInput(null, { min: '30', max: '250', required: true, placeholder: 'ק"ג' });
  const button = h('button', { type: 'submit', class: 'btn' }, 'שמירה');
  const submit = (event) => {
    event.preventDefault();
    busy(button, async () => {
      const weight = readNumber(input);
      try {
        await saveWeight(today(), weight);
        await saveProfile({ start_weight: weight, start_date: state.profile.start_date ?? today(), ...goalsFromStart(weight, state.profile.loss_goal, state.profile.protein_per_kg) });
        onDone();
      } catch (error) {
        console.error(error);
        saveFailed('המשקל');
      }
    });
  };
  return h('div', { class: 'login' }, logo(),
    h('form', { class: 'card stack', onSubmit: submit },
      h('h2', { class: 'center' }, 'כניסה ראשונה?'),
      field('המשקל ההתחלתי שלך, בק"ג', input, 'ממנו מחושבים יעד המשקל ויעד החלבון. אפשר לתקן אחר כך בהגדרות.'), button));
}
