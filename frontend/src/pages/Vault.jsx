import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi, formatDateTime } from '../hooks.js';
import { Alert, Field, Modal } from '../components/ui.jsx';

export const CATEGORIES = {
  documents: 'Where my documents are',
  accounts: 'Accounts and passwords',
  wishes: 'Final wishes',
  instructions: 'Instructions',
  other: 'Other',
};

const EMPTY = { title: '', body: '', category: 'documents' };

export function EntryList({ entries }) {
  return Object.entries(CATEGORIES).map(([key, label]) => {
    const items = entries.filter((e) => e.category === key);
    if (items.length === 0) return null;
    return (
      <div key={key} className="vault-group">
        <h3>{label}</h3>
        {items.map((e) => (
          <article key={e.id} className="vault-entry">
            <h4>{e.title}</h4>
            <p className="message-body">{e.body}</p>
          </article>
        ))}
      </div>
    );
  });
}

export default function Vault() {
  const { data, reload } = useApi('/vault');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');

  const open = (e) => { setEditing(e || 'new'); setForm(e ? { title: e.title, body: e.body, category: e.category } : EMPTY); setError(''); };
  const save = async (ev) => {
    ev.preventDefault();
    try {
      if (editing === 'new') await api('/vault', { method: 'POST', body: form });
      else await api(`/vault/${editing.id}`, { method: 'PATCH', body: form });
      setEditing(null);
      reload();
    } catch (err) {
      setError(err.message);
    }
  };
  const remove = async (e) => {
    if (!window.confirm(`Delete "${e.title}"?`)) return;
    await api(`/vault/${e.id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <>
      <div className="page-head">
        <h1>For my people</h1>
        <button className="btn btn-primary" onClick={() => open(null)}>Add a note</button>
      </div>
      <p className="muted">
        Leave the things your emergency contacts will need: where your will and papers are, how to reach your accounts,
        and what you want. Notes are encrypted and stay locked until your messages have been sent. Then every emergency
        contact who accepted can read them, and each time they do it shows up in your activity log.
      </p>
      {data?.released && <Alert kind="warning">Your messages have been sent, so your emergency contacts can read these notes now.</Alert>}
      {data?.viewedBy.length > 0 && (
        <p className="muted">Read by: {data.viewedBy.map((v) => `${v.name} (${formatDateTime(v.at)})`).join(', ')}</p>
      )}
      {Object.entries(CATEGORIES).map(([key, label]) => {
        const items = (data?.entries || []).filter((e) => e.category === key);
        if (items.length === 0) return null;
        return (
          <section key={key} className="card">
            <h2>{label}</h2>
            {items.map((e) => (
              <article key={e.id} className="vault-entry">
                <div className="page-head">
                  <h3>{e.title}</h3>
                  <div>
                    <button className="btn-link" onClick={() => open(e)}>Edit</button>
                    <button className="btn-link danger" onClick={() => remove(e)}>Delete</button>
                  </div>
                </div>
                <p className="message-body">{e.body}</p>
              </article>
            ))}
          </section>
        );
      })}
      {data?.entries.length === 0 && <p className="muted">No notes yet.</p>}

      <Modal open={Boolean(editing)} title={editing === 'new' ? 'Add a note' : 'Edit note'} onClose={() => setEditing(null)}>
        <form onSubmit={save}>
          <Alert>{error}</Alert>
          <Field label="Kind of note" id="vcat">
            <select id="vcat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Title" id="vtitle"><input id="vtitle" maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
          <Field label="Note" id="vbody" hint="Avoid writing full passwords here. Say where to find them instead, such as a password manager's emergency kit.">
            <textarea id="vbody" rows={8} maxLength={20000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required aria-describedby="vbody-hint" />
          </Field>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn btn-primary">Save</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
