import { useEffect, useRef, useState } from 'react';
import {
  type ProjectSummary,
  Autosave,
  deleteProject,
  listProjects,
  loadProject,
} from '@textile/format';
import { useDoc } from '../store/doc.js';
import { loadDocument, openFile, saveTwz, saveWif } from './fileActions.js';
import { useT } from '../i18n/index.js';
import { AboutDialog } from '../about/AboutDialog.js';

const autosave = new Autosave();

export function FileMenu() {
  const t = useT();
  const doc = useDoc();
  const inputRef = useRef<HTMLInputElement>(null);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [about, setAbout] = useState(false);

  // Autosave. There is no server copy of anything, so this is the only thing
  // standing between a crashed tab and a lost afternoon.
  useEffect(() => {
    autosave.schedule(doc);
    setSaved(false);
    const timer = setTimeout(() => setSaved(true), 1200);
    return () => clearTimeout(timer);
  }, [doc]);

  const pick = async (file: File) => {
    try {
      const { document, warnings } = await openFile(file);
      loadDocument(document);
      const opened = t('file.opened', { name: document.meta.name });
      setMessage(warnings.length > 0 ? `${opened} ${warnings.join(' ')}` : opened);
    } catch (err) {
      // A bad file must never be a blank screen. Say what is wrong with it.
      setMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const openProjects = async () => {
    setProjects(await listProjects());
  };

  return (
    <div className="group">
      <input
        ref={inputRef}
        type="file"
        accept=".twz,.wif,application/zip,text/plain"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void pick(file);
          e.target.value = ''; // so picking the same file twice still fires
        }}
      />

      <button className="tool" onClick={() => inputRef.current?.click()} title={t('file.openHint')}>
        {t('file.open')}
      </button>
      <button className="tool" onClick={() => saveTwz(doc)} title={t('file.saveHint')}>
        {t('file.save')}
      </button>
      <button
        className="tool"
        onClick={() => saveWif(doc)}
        title={t('file.exportWifHint')}
      >
        {t('file.exportWif')}
      </button>
      <button className="tool" onClick={openProjects}>
        {t('file.projects')}
      </button>
      <button
        className="tool"
        onClick={() => window.open('guide.html', '_blank', 'noopener')}
        title={t('file.guideHint')}
      >
        {t('file.guide')}
      </button>
      <button className="tool" onClick={() => setAbout(true)} title={t('about.buttonHint')}>
        {t('about.button')}
      </button>

      {about ? <AboutDialog onClose={() => setAbout(false)} /> : null}

      <span className={saved ? 'autosave on' : 'autosave'} title={t('file.projectsHint')}>
        {saved ? t('file.saved') : t('file.saving')}
      </span>

      {message ? (
        <div className="toast" role="status" onClick={() => setMessage(null)}>
          {message}
          <button className="toast-close">×</button>
        </div>
      ) : null}

      {projects ? (
        <div className="modal-backdrop" onClick={() => setProjects(null)}>
          <div
            className="modal"
            role="dialog"
            aria-label={t('file.projects')}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{t('file.projects')}</h2>
            <p className="hint-inline">{t('file.projectsHint')}</p>

            {projects.length === 0 ? (
              <p className="plan">{t('file.nothingSaved')}</p>
            ) : (
              <ul className="project-list">
                {projects.map((p) => (
                  <li key={p.id}>
                    <button
                      className="project"
                      onClick={async () => {
                        const document = await loadProject(p.id);
                        if (document) loadDocument(document);
                        setProjects(null);
                      }}
                    >
                      <b>{p.name}</b>
                      <span>{new Date(p.modified).toLocaleString()}</span>
                    </button>
                    <button
                      className="tool"
                      title={t('common.delete')}
                      onClick={async () => {
                        await deleteProject(p.id);
                        setProjects(await listProjects());
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="modal-actions">
              <button className="tool" onClick={() => setProjects(null)}>
                {t('file.close')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
