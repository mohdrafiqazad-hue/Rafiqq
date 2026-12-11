// Entry tab: upar switch. "Sab labour (roz)" = purani Entry screen (bilkul waisi hi),
// "Ek labour (bulk)" = ek labour ki date-wise entry.
import { useState } from 'react';
import { Segmented } from '../components/common.jsx';
import { t } from '../i18n/index.js';
import Entry from './Entry.jsx';
import BulkEntry from './BulkEntry.jsx';

const KEY = 'mgm-entry-mode';
const readMode = () => {
  try { return localStorage.getItem(KEY) === 'bulk' ? 'bulk' : 'daily'; } catch { return 'daily'; }
};

export default function EntryTab({ date, setDate, labourId, setLabourId, goTab, bulk, setBulk }) {
  const [mode, setModeState] = useState(readMode);
  const setMode = (m) => {
    setModeState(m);
    try { localStorage.setItem(KEY, m); } catch { /* ignore */ }
  };
  return (
    <div className="screen">
      <Segmented value={mode} onChange={setMode} options={[['daily', t('b.modeDaily')], ['bulk', t('b.modeBulk')]]} />
      {mode === 'daily' ? (
        <Entry date={date} setDate={setDate} labourId={labourId} setLabourId={setLabourId} goTab={goTab} />
      ) : (
        <BulkEntry
          labourId={bulk.labourId}
          setLabourId={(id) => setBulk((b) => ({ ...b, labourId: id }))}
          date={bulk.date}
          setDate={(d) => setBulk((b) => ({ ...b, date: d }))}
          goTab={goTab}
        />
      )}
    </div>
  );
}
