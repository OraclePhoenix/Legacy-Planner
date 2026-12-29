import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { useAction } from '../components/feedback.jsx';
import { Alert, Card, Loaded, PageHead, Progress, Row, Rows, Status } from '../components/ui.jsx';
import { formatDateTime, useApi } from '../hooks.js';
import { pathOf } from '../structure.js';
import { optionsFrom, t, tOr } from '../words.jsx';
import { TaskRow } from './Checklist.jsx';

function PlanLine({ to, label, count, words, value }) {
  const text = value ?? (count === undefined ? '' : count === 0 ? t('home.none') : t(words, { count }));
  return <li><Link className="row plan-line" to={pathOf(to)}><span>{label}</span><strong>{text}</strong></Link></li>;
}

export default function Home() {
  const { user } = useAuth();
  const tasks = useApi('/checklist');
  const contacts = useApi('/contacts');
  const messages = useApi('/templates');
  const notes = useApi('/vault');
  const trusted = useApi('/trustees');
  const runs = useApi('/activations');
  const audit = useApi('/audit?limit=5');
  const [run] = useAction();

  const current = runs.data?.current;
  const toggle = (item) => run(async () => {
    await api(`/checklist/${item.id}`, { method: 'PATCH', body: { status: 'completed' } });
    await tasks.reload();
  });

  return (
    <>
      <PageHead title={t('home.hello', { name: user.name.split(' ')[0] })} />
      {current && (
        <Alert kind="warning">
          {t('home.alert', { status: t(`send.status.${current.status}`).toLowerCase() })}{' '}
          <Link to={pathOf('send')}>{t('home.alertAction')}</Link>
        </Alert>
      )}
      <div className="columns">
        <Card tone="lead">
          <Loaded query={tasks} isEmpty={(d) => d.items.length === 0}
            empty={<>{t('home.firstTask')} <Link to={pathOf('checklist')}>{t('home.openChecklist')}</Link></>}>
            {({ items }) => {
              const left = items.filter((i) => i.status !== 'completed');
              const done = items.length - left.length;
              return (
                <>
                  <p className="figure"><strong>{done}</strong> {t('home.tasksDone', { count: items.length })}</p>
                  <Progress label={t('sections.checklist')} value={done} total={items.length} />
                  <h2>{t('home.nextUp')}</h2>
                  {left.length === 0
                    ? <p className="state">{t('home.nextEmpty')}</p>
                    : <Rows>{left.slice(0, 4).map((i) => <TaskRow key={i.id} item={i} onToggle={toggle} />)}</Rows>}
                  <Link to={pathOf('checklist')}>{t('home.openChecklist')}</Link>
                </>
              );
            }}
          </Loaded>
        </Card>
        <Card title={t('home.ready')}>
          <ul className="rows">
            <PlanLine to="contacts" label={t('home.contacts')} count={contacts.data?.contacts.length} words="home.contactsValue" />
            <PlanLine to="messages" label={t('home.messages')} count={messages.data?.templates.length} words="home.messagesValue" />
            <PlanLine to="vault" label={t('home.notes')} count={notes.data?.entries.length} words="home.notesValue" />
            <PlanLine to="trusted" label={t('home.trusted')} count={trusted.data?.trustees.filter((x) => x.status === 'accepted').length} words="home.trustedValue" />
            <PlanLine to="settings" label={t('home.inactivity')}
              value={user.inactivityEnabled ? t('home.inactivityOn', { days: user.inactivityDays }) : t('home.inactivityOff')} />
          </ul>
          {runs.data?.activations[0] && !current && (
            <p className="muted">{formatDateTime(runs.data.activations[0].createdAt)} <Status value={runs.data.activations[0].status} words="send.status" /></p>
          )}
        </Card>
        {tasks.data?.items.length > 0 && (
          <Card title={t('home.progress')}>
            {optionsFrom('checklist.categories').map(({ value, label }) => {
              const items = tasks.data.items.filter((i) => i.category === value);
              if (items.length === 0) return null;
              const done = items.filter((i) => i.status === 'completed').length;
              return (
                <div key={value} className="meter">
                  <p><span>{label}</span><span className="muted">{t('checklist.progress', { done, total: items.length })}</span></p>
                  <Progress label={label} value={done} total={items.length} />
                </div>
              );
            })}
          </Card>
        )}
        <Card title={t('home.recent')}>
          <Loaded query={audit} isEmpty={(d) => d.entries.length === 0} empty={t('activity.empty')}>
            {({ entries }) => (
              <Rows>
                {entries.map((e) => <Row key={e.id} title={tOr('activity.events', e.action, e.action)} detail={formatDateTime(e.created_at)} />)}
              </Rows>
            )}
          </Loaded>
          <Link to={pathOf('activity')}>{t('home.openActivity')}</Link>
        </Card>
      </div>
    </>
  );
}
