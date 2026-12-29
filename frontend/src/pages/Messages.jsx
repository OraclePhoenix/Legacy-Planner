import { useState } from 'react';
import { api } from '../api/client.js';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { AreaField, Button, Card, CheckField, FormSheet, Loaded, PageHead, SelectField, TextField } from '../components/ui.jsx';
import { fillName, useApi, useForm } from '../hooks.js';
import { optionsFrom, t } from '../words.jsx';

const EMPTY = { name: '', body: '', channel: 'sms', subject: '', contactIds: [] };
const NAME_TAG = '{{name}}';
// The server's limits: longer than this can't go out as a text.
const LIMIT = { sms: 1600, both: 1600, email: 10000 };

function MessageSheet({ message, contacts, onClose, onSaved }) {
  const { notify, confirm } = useFeedback();
  const [run] = useAction();
  const [form, bind, setForm] = useForm(message
    ? { name: message.name, body: message.body, channel: message.channel, subject: message.subject || '', contactIds: message.contactIds }
    : EMPTY);
  const max = LIMIT[form.channel];
  const previewName = contacts.find((c) => c.id === form.contactIds[0])?.name || t('messages.previewName');

  const submit = async () => {
    await api(message ? `/templates/${message.id}` : '/templates', { method: message ? 'PATCH' : 'POST', body: { ...form, subject: form.subject || null } });
    onSaved();
    notify(t('messages.saved'));
  };
  const remove = async () => {
    if (!(await confirm({ text: t('messages.deleteConfirm', { name: message.name }), action: t('common.delete') }))) return;
    if (await run(() => api(`/templates/${message.id}`, { method: 'DELETE' }), t('messages.deleted'))) onSaved();
  };
  const pick = (id) => (on) => setForm({ ...form, contactIds: on ? [...form.contactIds, id] : form.contactIds.filter((x) => x !== id) });

  return (
    <FormSheet open title={t(message ? 'messages.editTitle' : 'messages.addTitle')} onClose={onClose} submit={submit} onDelete={message && remove}>
      <TextField label={t('messages.fields.name')} required {...bind('name')} />
      <SelectField label={t('messages.fields.channel')} hint={t('messages.channelHint')} options={optionsFrom('messages.channels')} {...bind('channel')} />
      {form.channel !== 'sms' && <TextField label={t('messages.fields.subject')} maxLength={200} {...bind('subject')} />}
      <AreaField label={t('messages.fields.body')} rows={6} required maxLength={max}
        hint={t('messages.bodyHint', { tag: NAME_TAG, length: form.body.length, max })} {...bind('body')} />
      {form.body && <div className="preview"><strong>{t('messages.preview')}</strong>{'\n'}{fillName(form.body, previewName)}</div>}
      <fieldset>
        <legend>{t('messages.fields.recipients')}</legend>
        {contacts.map((c) => (
          <CheckField key={c.id} label={c.name} detail={[c.phone, c.email].filter(Boolean).join(' · ')} value={form.contactIds.includes(c.id)} onChange={pick(c.id)} />
        ))}
        {contacts.length === 0 && <p className="muted">{t('messages.noContacts')}</p>}
      </fieldset>
    </FormSheet>
  );
}

export default function Messages() {
  const messages = useApi('/templates');
  const contacts = useApi('/contacts');
  const [editing, setEditing] = useState(null);
  const [run, busy] = useAction();
  const people = contacts.data?.contacts || [];
  const close = () => setEditing(null);

  const sendTest = (m) => run(
    () => api('/me/test-message', { method: 'POST', body: { templateId: m.id } }),
    (res) => t(res.mode === 'mock' ? 'messages.testMock' : 'messages.testLive', { name: m.name, to: res.to }),
  );

  return (
    <>
      <PageHead title={t('screens.messages')} intro={t('messages.intro')}>
        <Button look="primary" onClick={() => setEditing({})}>{t('messages.add')}</Button>
      </PageHead>
      <Loaded query={messages} isEmpty={(d) => d.templates.length === 0} empty={t('messages.empty')}>
        {({ templates }) => templates.map((m) => {
          const names = m.contactIds.map((id) => people.find((c) => c.id === id)?.name).filter(Boolean).join(', ');
          return (
            <Card key={m.id} title={m.name} aside={<span className="muted">{t(`messages.channels.${m.channel}`)}</span>}>
              <p className="muted">{names ? t('messages.to', { names }) : t('messages.toNobody')}</p>
              <p className="written">{m.body}</p>
              <div className="actions">
                <Button disabled={busy} onClick={() => sendTest(m)}>{t('messages.test')}</Button>
                <Button onClick={() => setEditing({ message: m })} aria-label={t('messages.editNamed', { name: m.name })}>{t('messages.editTitle')}</Button>
              </div>
            </Card>
          );
        })}
      </Loaded>
      {editing && <MessageSheet message={editing.message} contacts={people} onClose={close} onSaved={() => { close(); messages.reload(); }} />}
    </>
  );
}
