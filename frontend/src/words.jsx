import words from '../design/words.json';

const find = (key) => key.split('.').reduce((node, part) => node?.[part], words);

// t('contacts.imported', { count: 3 }) looks the words up in design/words.json.
// With a `count`, the _one or _other version is used when there is one.
export function t(key, values = {}) {
  let text = find(key);
  if (text === undefined && values.count !== undefined) text = find(`${key}_${values.count === 1 ? 'one' : 'other'}`);
  if (typeof text !== 'string') {
    if (import.meta.env?.DEV) throw new Error(`design/words.json has no "${key}"`);
    return key;
  }
  return text.replace(/\{(\w+)\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])));
}

// For names that come from the server, such as event types a newer server may add.
export const tOr = (group, id, fallback) => find(group)?.[id] ?? fallback;

export const optionsFrom = (group) => Object.entries(find(group)).map(([value, label]) => ({ value, label }));

// Same as t(), with **double stars** shown in bold. Values are filled in after
// the stars are read, so a name containing stars stays plain text.
export function T({ k, ...values }) {
  return t(k).split('**').map((part, i) => {
    const text = part.replace(/\{(\w+)\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])));
    return i % 2 ? <strong key={i}>{text}</strong> : text;
  });
}
