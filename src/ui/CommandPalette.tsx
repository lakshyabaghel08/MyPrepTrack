import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { syllabus } from '../data/syllabus';
import { usePractice } from '../store/practiceStore';
import { useStore } from '../store/store';
import { Icon } from './icons';
import { navigate } from './router';

interface PaletteItem {
  id: string;
  group: 'Go' | 'Do' | 'Find';
  title: string;
  hint: string;
  action: () => void;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const listId = useId();
  const { db, updateSettings } = useStore();
  const { questionIndex, tests } = usePractice();

  useEffect(() => {
    if (open) {
      prevFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setIdx(0);
      inputRef.current?.focus();
    } else {
      prevFocusRef.current?.focus?.();
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const go: PaletteItem[] = [
      { id: 'go-dash', group: 'Go', title: 'Today / Dashboard', hint: 'Overview', action: () => navigate('/dashboard') },
      { id: 'go-timer', group: 'Go', title: 'Focus', hint: 'Timer & Sound', action: () => navigate('/timer') },
      { id: 'go-forest', group: 'Go', title: 'Forest Canopy', hint: 'Focus', action: () => navigate('/forest') },
      { id: 'go-tasks', group: 'Go', title: 'Daily Planner', hint: 'Plan', action: () => navigate('/tasks') },
      { id: 'go-cal', group: 'Go', title: 'Calendar', hint: 'Plan', action: () => navigate('/calendar') },
      { id: 'go-upsc-syl', group: 'Go', title: 'UPSC Syllabus', hint: 'UPSC CSE', action: () => navigate('/syllabus') },
      { id: 'go-upsc-rev', group: 'Go', title: 'UPSC Revision R1–R5', hint: 'UPSC CSE', action: () => navigate('/revision') },
      { id: 'go-lec', group: 'Go', title: 'Geography Lectures', hint: 'UPSC CSE', action: () => navigate('/lectures') },
      { id: 'go-ans', group: 'Go', title: 'Answer Writing', hint: 'UPSC CSE', action: () => navigate('/answers') },
      { id: 'go-ca', group: 'Go', title: 'Current Affairs', hint: 'Shared', action: () => navigate('/current-affairs') },
      { id: 'go-tc', group: 'Go', title: 'PYQ Test Centre', hint: 'Practice', action: () => navigate('/test-centre') },
      { id: 'go-topic', group: 'Go', title: 'Topic & Custom Practice', hint: 'Practice', action: () => navigate('/topic') },
      { id: 'go-smart', group: 'Go', title: 'Smart Practice', hint: 'Practice', action: () => navigate('/smart') },
      { id: 'go-mistakes', group: 'Go', title: 'Mistake Book', hint: 'Review', action: () => navigate('/mistakes') },
      { id: 'go-qrev', group: 'Go', title: 'Question Revision Queue', hint: 'Review', action: () => navigate('/q-revision') },
      { id: 'go-msyl', group: 'Go', title: 'MPPSC 2026 Syllabus', hint: 'MPPSC', action: () => navigate('/mppsc-syllabus') },
      { id: 'go-bank', group: 'Go', title: 'Question Bank Manager', hint: 'Manage', action: () => navigate('/bank') },
      { id: 'go-hours', group: 'Go', title: 'Study Hours & Heatmap', hint: 'Insights', action: () => navigate('/hours') },
      { id: 'go-analytics', group: 'Go', title: 'Preparation Analytics', hint: 'Insights', action: () => navigate('/analytics') },
      { id: 'go-settings', group: 'Go', title: 'Settings & Backups', hint: 'System', action: () => navigate('/settings') },
    ];

    const doItems: PaletteItem[] = [
      {
        id: 'do-track-upsc',
        group: 'Do',
        title: 'Switch Exam Track → UPSC CSE',
        hint: `Current: ${db.settings.examTrack.toUpperCase()}`,
        action: () => updateSettings({ examTrack: 'upsc' }),
      },
      {
        id: 'do-track-mppsc',
        group: 'Do',
        title: 'Switch Exam Track → MPPSC',
        hint: `Current: ${db.settings.examTrack.toUpperCase()}`,
        action: () => updateSettings({ examTrack: 'mppsc' }),
      },
      {
        id: 'do-track-comb',
        group: 'Do',
        title: 'Switch Exam Track → Combined',
        hint: `Current: ${db.settings.examTrack.toUpperCase()}`,
        action: () => updateSettings({ examTrack: 'combined' }),
      },
    ];

    const unfinished = tests.find((t) => t.status === 'in_progress' || t.status === 'paused');
    if (unfinished) {
      doItems.unshift({
        id: 'do-resume',
        group: 'Do',
        title: `Resume unfinished test: ${unfinished.label}`,
        hint: `${unfinished.question_ids.length} Qs`,
        action: () => navigate(`/runner/${encodeURIComponent(unfinished.id)}`),
      });
    }

    const find: PaletteItem[] = [];
    if (q.length >= 2) {
      // Search UPSC topics
      let count = 0;
      for (const t of syllabus.topics) {
        if (count >= 6) break;
        if (t.title.toLowerCase().includes(q)) {
          find.push({
            id: `upsc-t-${t.id}`,
            group: 'Find',
            title: t.title,
            hint: 'UPSC Topic',
            action: () => navigate('/syllabus'),
          });
          count += 1;
        }
      }
      // Search Question Bank subjects/topics & stems
      const seenTopic = new Set<string>();
      for (const meta of questionIndex.values()) {
        if (find.length >= 16) break;
        if (meta.topic && !seenTopic.has(meta.topic) && meta.topic.toLowerCase().includes(q)) {
          seenTopic.add(meta.topic);
          find.push({
            id: `qb-t-${meta.id}`,
            group: 'Find',
            title: `${meta.subject}: ${meta.topic}`,
            hint: 'Practice Topic',
            action: () => navigate(`/topic/${encodeURIComponent(meta.subject)}||${encodeURIComponent(meta.topic || '')}`),
          });
        } else if (meta.stemPreview.toLowerCase().includes(q)) {
          find.push({
            id: `qb-q-${meta.id}`,
            group: 'Find',
            title: meta.stemPreview,
            hint: `${meta.subject} · ${meta.year || ''}`,
            action: () => navigate(`/bank/browse/${encodeURIComponent(meta.id)}`),
          });
        }
      }
    }

    const all = [...doItems, ...go, ...find];
    if (!q) return all.slice(0, 14);
    return all.filter((it) => it.title.toLowerCase().includes(q) || it.hint.toLowerCase().includes(q)).slice(0, 16);
  }, [query, db.settings.examTrack, updateSettings, questionIndex, tests]);

  if (!open) return null;

  const runItem = (item: PaletteItem) => {
    item.action();
    onClose();
  };

  return (
    <div
      className="overlay instant"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal wide palette-modal">
        <div className="palette-head">
          <Icon name="search" size={16} className="muted" />
          <input
            ref={inputRef}
            className="palette-input"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={items[idx] ? `${listId}-${items[idx].id}` : undefined}
            aria-autocomplete="list"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="Jump to any screen, switch UPSC/MPPSC track, or search topics & questions…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[idx]) {
                e.preventDefault();
                runItem(items[idx]);
              }
            }}
          />
          <button className="btn xs ghost" onClick={onClose}>
            Esc
          </button>
        </div>
        <div id={listId} className="palette-list" role="listbox">
          {items.length === 0 ? (
            <div className="empty" style={{ padding: 24 }}>
              <div className="small">No matches for "{query}"</div>
            </div>
          ) : (
            items.map((it, i) => (
              <button
                id={`${listId}-${it.id}`}
                key={it.id}
                role="option"
                aria-selected={i === idx}
                className={`palette-item ${i === idx ? 'active' : ''}`}
                onMouseEnter={() => setIdx(i)}
                onClick={() => runItem(it)}
              >
                <span className="chip">{it.group}</span>
                <span className="grow" style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {it.title}
                </span>
                <span className="tiny muted">{it.hint}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
