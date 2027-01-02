// The app has two pages, one for each account: index.html and coco.html. The code is the same, and the data
// is apart: another login, and Row Level Security in the database.
export const isCoco = document.documentElement.dataset.account === 'coco';

// There is no real mailbox, so the login screen asks only for a password
export const LOGIN_EMAIL = isCoco ? 'coco@example.com' : 'kokus@example.com';

// The first link has a password for one use, and with it she chooses her own
export const invite = (isCoco && /^#invite=([\w-]{20,})$/.exec(location.hash)?.[1]) || null;

// Both pages can be opened on the same phone, so each keeps its own things there
export const storeName = (name) => (isCoco ? `${name}-coco` : name);
