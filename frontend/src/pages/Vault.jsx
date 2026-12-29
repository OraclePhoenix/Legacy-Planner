import { useState } from 'react';
import { api } from '../api/client.js';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { Alert, AreaField, Button, Card, FormSheet, Loaded, PageHead, Row, Rows, SelectField, TextField } from '../components/ui.jsx';
import { formatDateTime, useApi, useForm } from '../hooks.js';
import { optionsFrom, t } from '../words.jsx';

// Notes grouped by kind. `wrap` draws one group, so the owner's screen and the
// emergency contact's sheet can share the grouping.
export function NoteGroups({ entries, wrap, onOpen }) {
  return optionsFrom('vault.categories').map(({ value, label }) => {
    const own = entries.filter((e) => e.category === value);
    if (own.length === 0) return null;
    return wrap(label, (
      <Rows>{own.map((e) => <Row key={e.id} title={e.title} note={e.body} onOpen={onOpen && (() => onOpen(e))} />)}</Rows>
    ));
  });
}

function NoteSheet({ note, onClose, onSaved }) {
  const { notify, confirm } = useFeedback();
  const [run] = useAction();
  const [form, bind] = useForm(note ? { title: note.title, body: note.body, category: note.category } : { title: '', body: '', category: 'documents' });

  const submit = async () => {
    await api(note ? `/vault/${note.id}` : '/vault', { method: note ? 'PATCH' : 'POST', body: form });
    onSaved();
    notify(t('vault.saved'));
  };
  const remove = async () => {
    if (!(await confirm({ text: t('vault.deleteConfirm', { name: note.title }), action: t('common.delete') }))) return;
    if (await run(() => api(`/vault/${note.id}`, { method: 'DELETE' }), t('vault.deleted'))) onSaved();
  };

  return (
    <FormSheet open title={t(note ? 'vault.editTitle' : 'vault.addTitle')} onClose={onClose} submit={submit} onDelete={note && remove}>
      <SelectField label={t('vault.fields.category')} options={optionsFrom('vault.categories')} {...bind('category')} />
      <TextField label={t('vault.fields.title')} maxLength={200} required {...bind('title')} />
      <AreaField label={t('vault.fields.body')} hint={t('vault.bodyHint')} rows={8} maxLength={20000} required {...bind('body')} />
    </FormSheet>
  );
}

export default function Vault() {
  const vault = useApi('/vault');
  const [editing, setEditing] = useState(null);
  const close = () => setEditing(null);

  return (
    <>
      <PageHead title={t('screens.vault')} intro={t('vault.intro')}>
        <Button look="primary" onClick={() => setEditing({})}>{t('vault.add')}</Button>
      </PageHead>
      {vault.data?.released && <Alert kind="warning">{t('vault.released')}</Alert>}
      {vault.data?.viewedBy.length > 0 && (
        <p className="muted">{t('vault.readBy', { names: vault.data.viewedBy.map((v) => `${v.name} (${formatDateTime(v.at)})`).join(', ') })}</p>
      )}
      <Loaded query={vault} isEmpty={(d) => d.entries.length === 0} empty={t('vault.empty')}>
        {({ entries }) => <NoteGroups entries={entries} onOpen={(note) => setEditing({ note })} wrap={(label, rows) => <Card key={label} title={label}>{rows}</Card>} />}
      </Loaded>
      {editing && <NoteSheet note={editing.note} onClose={close} onSaved={() => { close(); vault.reload(); }} />}
    </>
  );
}
