/** HTML-escape anything going into innerHTML / attribute values (the one copy every module imports). */
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
