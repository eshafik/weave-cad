import { useT } from '../i18n/index.js';

/**
 * Who made this, and how to reach them.
 *
 * A modal rather than a separate page: contact details are a few lines, and a
 * dialog keeps the person in their design instead of navigating away. The links
 * open in new tabs so a click never loses their work.
 *
 * The details below are the developer's own, published at their request.
 */

const LINKEDIN = 'https://www.linkedin.com/in/shafikte/';
const WHATSAPP_NUMBER = '+8801740999768';
const WHATSAPP_LINK = 'https://wa.me/8801740999768';
const MEVRIK = 'https://www.mevrik.com';

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const t = useT();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal about"
        role="dialog"
        aria-label={t('about.title')}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{t('about.title')}</h2>
        <p className="about-blurb">{t('about.blurb')}</p>

        <div className="about-card">
          <div className="about-name">Shafik</div>
          <div className="about-role">
            {t('about.role')}{' '}
            <a href={MEVRIK} target="_blank" rel="noopener noreferrer">
              Mevrik
            </a>
          </div>

          {/* The story that explains why THIS person built THIS app. */}
          <p className="about-story">{t('about.story')}</p>

          <dl className="about-edu">
            <dt>{t('about.education')}</dt>
            <dd>BSc, Textile Engineering — DUET</dd>
            <dd>MSc, Computer Science — Jahangirnagar University</dd>
          </dl>

          <div className="about-links">
            <a className="about-link linkedin" href={LINKEDIN} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">in</span>
              {t('about.linkedin')}
            </a>
            <a className="about-link whatsapp" href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">✆</span>
              {t('about.whatsapp')}
              <em>{WHATSAPP_NUMBER}</em>
            </a>
          </div>
        </div>

        <div className="modal-actions">
          <button className="tool primary" onClick={onClose}>
            {t('about.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
