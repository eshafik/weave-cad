import { useState } from 'react';
import { type WeaveEntry, categories, infoOf, weavesIn } from '@textile/weaves';
import { useT } from '../i18n/index.js';

interface Props {
  selectedId: string | null;
  onPick: (entry: WeaveEntry) => void;
}

export function WeaveLibrary({ selectedId, onPick }: Props) {
  const t = useT();
  const [open, setOpen] = useState<string | null>('twill');

  return (
    <div className="library">
      {categories().map((cat) => {
        const entries = weavesIn(cat);
        const expanded = open === cat;
        return (
          <section key={cat} className="lib-cat">
            <button
              className="lib-head"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : cat)}
            >
              <span className={expanded ? 'caret open' : 'caret'}>▸</span>
              {t(`library.${cat}` as 'library.twill')}
              <span className="lib-count">{entries.length}</span>
            </button>

            {expanded ? (
              <div className="lib-list">
                {entries.map((entry) => {
                  const info = infoOf(entry);
                  return (
                    <button
                      key={entry.id}
                      className={entry.id === selectedId ? 'weave active' : 'weave'}
                      onClick={() => onPick(entry)}
                      title={entry.note}
                    >
                      <span className="weave-name">
                        {entry.name}
                        {entry.verified === false ? (
                          <i
                            className="unverified"
                            title={t('library.unverified')}
                          >
                            ?
                          </i>
                        ) : null}
                      </span>
                      {/* Facts derived from the weave itself, never asserted in the JSON. */}
                      <span className="weave-meta">
                        {info.width}×{info.height} · {t('library.shafts', { count: info.shafts })}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
