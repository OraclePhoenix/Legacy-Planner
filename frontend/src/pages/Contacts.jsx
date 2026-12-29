import { useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { Alert, Button, Card, FormSheet, Loaded, PageHead, Row, Rows, SelectField, TextField } from '../components/ui.jsx';
import { useApi, useForm } from '../hooks.js';
import { saveTextFile } from '../platform.js';
import { optionsFrom, t } from '../words.jsx';

const EMPTY = { name: '', phone: '', email: '', relationship: '', priority: '2' };
const orBlank = (c) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, String(c[k] ?? '')]));

function ContactSheet({ contact, onClose, onSaved }) {
  const { notify, confirm } = useFeedback();
  const [run] = useAction();
  const [form, bind] = useForm(contact ? orBlank(contact) : EMPTY);

  const submit = async () => {
    const body = { name: form.name, phone: form.phone || null, email: form.email || null, relationship: form.relationship || null, priority: Number(form.priority) };
    await api(contact ? `/contacts/${contact.id}` : '/contacts', { method: contact ? 'PATCH' : 'POST', body });
    onSaved();
    notify(t('contacts.saved'));
  };
  const remove = async () => {
    if (!(await confirm({ text: t('contacts.deleteConfirm', { name: contact.name }), action: t('common.delete') }))) return;
    if (await run(() => api(`/contacts/${contact.id}`, { method: 'DELETE' }), t('contacts.deleted'))) onSaved();
  };

  return (
    <FormSheet open title={t(contact ? 'contacts.editTitle' : 'contacts.addTitle')} onClose={onClose} submit={submit} onDelete={contact && remove}>
      <TextField label={t('contacts.fields.name')} required autoComplete="off" {...bind('name')} />
      <TextField label={t('contacts.fields.phone')} type="tel" hint={t('contacts.phoneHint')} autoComplete="off" {...bind('phone')} />
      <TextField label={t('contacts.fields.email')} type="email" autoComplete="off" {...bind('email')} />
      <div className="fields">
        <TextField label={t('contacts.fields.relationship')} {...bind('relationship')} />
        <SelectField label={t('contacts.fields.priority')} options={optionsFrom('contacts.priorities')} {...bind('priority')} />
      </div>
    </FormSheet>
  );
}

function ImportExport({ onImported }) {
  const fileRef = useRef(null);
  const [result, setResult] = useState(null);
  const [run, busy] = useAction();

  const importCsv = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    await run(async () => { setResult(await api('/contacts/import', { method: 'POST', body })); onImported(); });
    fileRef.current.value = '';
  };
  const exportCsv = () => run(async () => saveTextFile('contacts.csv', await api('/contacts/export', { as: 'text' }), 'text/csv'));

  return (
    <Card title={t('contacts.file')}>
      <p className="muted">{t('contacts.fileHint')}</p>
      {result && (
        <Alert kind={result.errors.length ? 'warning' : 'info'}>
          {t('contacts.imported', { count: result.imported })}
          {result.errors.length > 0 && <ul>{result.errors.map((e, i) => <li key={i}>{t('contacts.importRow', { row: e.row, message: e.message })}</li>)}</ul>}
        </Alert>
      )}
      <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} aria-label={t('contacts.import')} onChange={importCsv} />
      <div className="actions">
        <Button disabled={busy} onClick={() => fileRef.current.click()}>{t('contacts.import')}</Button>
        <Button disabled={busy} onClick={exportCsv}>{t('contacts.export')}</Button>
      </div>
    </Card>
  );
}

export default function Contacts() {
  const contacts = useApi('/contacts');
  const [editing, setEditing] = useState(null);
  const close = () => setEditing(null);

  return (
    <>
      <PageHead title={t('screens.contacts')} intro={t('contacts.intro')}>
        <Button look="primary" onClick={() => setEditing({})}>{t('contacts.add')}</Button>
      </PageHead>
      <Card>
        <Loaded query={contacts} isEmpty={(d) => d.contacts.length === 0} empty={t('contacts.empty')}>
          {(d) => (
            <Rows>
              {d.contacts.map((c) => (
                <Row key={c.id} title={c.name} detail={[c.relationship, c.phone, c.email].filter(Boolean).join(' · ')}
                  after={c.priority === 1 && <span className="status status-good">{t('contacts.priorities.1')}</span>}
                  onOpen={() => setEditing({ contact: c })} />
              ))}
            </Rows>
          )}
        </Loaded>
      </Card>
      <ImportExport onImported={contacts.reload} />
      {editing && <ContactSheet contact={editing.contact} onClose={close} onSaved={() => { close(); contacts.reload(); }} />}
    </>
  );
}
