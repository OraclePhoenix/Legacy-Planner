import { useState } from 'react';
import { api } from '../api/client.js';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { AreaField, Button, Card, FormSheet, Loaded, PageHead, Row, Rows, SelectField, TextField } from '../components/ui.jsx';
import { formatDate, isOverdue, useApi, useForm } from '../hooks.js';
import { optionsFrom, t } from '../words.jsx';

const EMPTY = { title: '', category: 'personal', priority: 'medium', dueDate: '', notes: '' };

export function TaskRow({ item, onToggle, onOpen }) {
  const done = item.status === 'completed';
  const late = !done && isOverdue(item.dueDate);
  const facts = [
    item.dueDate && !done && <span key="due" className={late ? 'late' : ''}>{t(late ? 'checklist.overdue' : 'checklist.due', { date: formatDate(item.dueDate) })}</span>,
    item.priority === 'high' && !done && <span key="high">{t('checklist.highPriority')}</span>,
  ].filter(Boolean);
  return (
    <Row title={item.title} done={done} note={onOpen && item.notes}
      detail={facts.length > 0 && facts.map((f, i) => (i ? [' · ', f] : f))}
      onOpen={onOpen && (() => onOpen(item))}
      before={<label className="tick"><input type="checkbox" className="check" checked={done} onChange={() => onToggle(item)} aria-label={t('checklist.markDone', { name: item.title })} /></label>} />
  );
}

function TaskSheet({ item, onClose, onSaved }) {
  const { notify, confirm } = useFeedback();
  const [run] = useAction();
  const [form, bind] = useForm(item ? { ...EMPTY, ...item, dueDate: item.dueDate?.slice(0, 10) || '', notes: item.notes || '' } : EMPTY);

  const submit = async () => {
    const body = { title: form.title, category: form.category, priority: form.priority, dueDate: form.dueDate || null, notes: form.notes || null };
    await api(item ? `/checklist/${item.id}` : '/checklist', { method: item ? 'PATCH' : 'POST', body });
    onSaved();
    notify(t('checklist.saved'));
  };
  const remove = async () => {
    if (!(await confirm({ text: t('checklist.deleteConfirm', { name: item.title }), action: t('common.delete') }))) return;
    if (await run(() => api(`/checklist/${item.id}`, { method: 'DELETE' }), t('checklist.deleted'))) onSaved();
  };

  return (
    <FormSheet open title={t(item ? 'checklist.editTitle' : 'checklist.addTitle')} onClose={onClose} submit={submit} onDelete={item && remove}>
      <TextField label={t('checklist.fields.title')} maxLength={200} required {...bind('title')} />
      <div className="fields">
        <SelectField label={t('checklist.fields.category')} options={optionsFrom('checklist.categories')} {...bind('category')} />
        <SelectField label={t('checklist.fields.priority')} options={optionsFrom('checklist.priorities')} {...bind('priority')} />
        <TextField label={t('checklist.fields.dueDate')} type="date" {...bind('dueDate')} />
      </div>
      <AreaField label={t('checklist.fields.notes')} rows={3} maxLength={5000} {...bind('notes')} />
    </FormSheet>
  );
}

export default function Checklist() {
  const tasks = useApi('/checklist');
  const [editing, setEditing] = useState(null);
  const [run] = useAction();
  const toggle = (item) => run(async () => {
    await api(`/checklist/${item.id}`, { method: 'PATCH', body: { status: item.status === 'completed' ? 'pending' : 'completed' } });
    await tasks.reload();
  });
  const close = () => setEditing(null);

  return (
    <>
      <PageHead title={t('screens.checklist')}><Button look="primary" onClick={() => setEditing({})}>{t('checklist.add')}</Button></PageHead>
      <Loaded query={tasks} isEmpty={(d) => d.items.length === 0} empty={t('checklist.empty')}>
        {({ items }) => optionsFrom('checklist.categories').map(({ value, label }) => {
          const own = items.filter((i) => i.category === value).sort((a, b) => (a.status === 'completed') - (b.status === 'completed'));
          if (own.length === 0) return null;
          const done = own.filter((i) => i.status === 'completed').length;
          return (
            <Card key={value} title={label} aside={<span className="muted">{t('checklist.progress', { done, total: own.length })}</span>}>
              <Rows>{own.map((i) => <TaskRow key={i.id} item={i} onToggle={toggle} onOpen={(item) => setEditing({ item })} />)}</Rows>
            </Card>
          );
        })}
      </Loaded>
      {editing && <TaskSheet item={editing.item} onClose={close} onSaved={() => { close(); tasks.reload(); }} />}
    </>
  );
}
