import { LOGIN_EMAIL, supabase } from '../supabase.js';
import { goalsFromStart, today } from '../calc.js';
import { saveProfile, saveWeight, state } from '../data.js';
import { busy, field, h, iconButton, numberInput, readNumber, saveFailed } from '../ui.js';

const logo = () => h('div', { class: 'brand' },
  h('img', { class: 'logo', src: 'images/logo.png', width: '640', height: '649', alt: '' }), h('h1', {}, 'קוקוס וקוביות'));

export function renderLogin() {
  const error = h('p', { class: 'error-text', role: 'alert', hidden: true });
  const input = h('input', { type: 'password', autocomplete: 'current-password', required: true, dir: 'auto' });
  const eye = iconButton('eye', 'הצגת הסיסמה', () => {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    eye.setAttribute('aria-label', reveal ? 'הסתרת הסיסמה' : 'הצגת הסיסמה');
  });
  const passwordField = field('סיסמה', input);
  passwordField.append(h('div', { class: 'with-eye' }, input, eye), error);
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
    h('form', { class: 'card stack', onSubmit: submit }, h('h2', { class: 'center' }, 'הכניסה לאפליקציה'), passwordField, button));
}

export function renderFirstWeight(onDone) {
  if (!state.profile) {
    return h('div', { class: 'login' }, logo(), h('p', { class: 'card center' }, 'החשבון עדיין לא הוגדר. צריך להשלים את ההגדרה במסד הנתונים.'));
  }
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
