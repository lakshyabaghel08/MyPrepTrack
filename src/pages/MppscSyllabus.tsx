import React, { useEffect, useMemo, useState } from 'react';
import {
  effectiveNodeStatus,
  loadMppscSyllabus,
  mppscNodeLabel,
  mppscSummaryStats,
  nextMppscStatus,
  type MppscNode,
  type MppscSyllabusModel,
} from '../mppsc/mppscSyllabus';
import { isDevanagari } from '../mppsc/util';
import { usePractice } from '../store/practiceStore';
import { Card, StatusChip } from '../ui/components';
import { navigate } from '../ui/router';
import { useToast } from '../ui/toast';

export function MppscSyllabus() {
  const { mppscSyllabusProgress, setMppscNodeStatus } = usePractice();
  const { push } = useToast();
  const [model, setModel] = useState<MppscSyllabusModel | null>(null);
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [query, setQuery] = useState('');
  const [examFilter, setExamFilter] = useState<'all' | 'prelims' | 'mains'>('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showOfficialHindi, setShowOfficialHindi] = useState(false);

  useEffect(() => {
    void loadMppscSyllabus().then((m) => {
      setModel(m);
      setExpanded(new Set(m.exams.flatMap((e) => [e.id, e.childIds[0]].filter(Boolean))));
    });
  }, []);

  const summary = useMemo(
    () => (model ? mppscSummaryStats(model, mppscSyllabusProgress) : { total: 0, done: 0, revised: 0, inProgress: 0, pct: 0 }),
    [model, mppscSyllabusProgress],
  );

  const searchHits = useMemo(() => {
    if (!model || !query.trim()) return null;
    const q = query.trim().toLowerCase();
    const hits = new Set<string>();
    for (const node of model.nodes.values()) {
      const en = mppscNodeLabel(node, 'en').text.toLowerCase();
      const hi = mppscNodeLabel(node, 'hi').text.toLowerCase();
      if (en.includes(q) || hi.includes(q)) {
        let cur: MppscNode | undefined = node;
        while (cur) {
          hits.add(cur.id);
          cur = cur.parentId ? model.nodes.get(cur.parentId) : undefined;
        }
      }
    }
    return hits;
  }, [model, query]);

  if (!model) return <Card className="card-pad"><div className="small muted">Loading official MPPSC 2026 syllabus…</div></Card>;

  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const cycle = async (node: MppscNode) => {
    const cur = effectiveNodeStatus(model, node.id, mppscSyllabusProgress);
    const next = nextMppscStatus(cur);
    await setMppscNodeStatus(node.id, next);
    push(`Marked ${next.replace('_', ' ')}`, 'ok');
  };

  const exams = model.exams.filter((e) => (examFilter === 'all' ? true : e.id.toLowerCase().includes(examFilter)));

  const renderNode = (nodeId: string, depth: number): React.ReactNode => {
    const node = model.nodes.get(nodeId);
    if (!node) return null;
    if (searchHits && !searchHits.has(node.id)) return null;
    const hasChildren = node.childIds.length > 0;
    const open = searchHits ? true : expanded.has(node.id);
    const lbl = mppscNodeLabel(node, lang);
    const status = effectiveNodeStatus(model, node.id, mppscSyllabusProgress);
    const pyqs = model.pyqLinks[node.id] || [];
    const deva = isDevanagari(lbl.text);
    const officialHi = node.text?.hi || node.titles?.hi;

    return (
      <div key={node.id} style={{ marginLeft: depth > 0 ? 18 : 0 }}>
        <div className="tree-row">
          {hasChildren ? (
            <button className={`tw ${open ? 'open' : ''}`} style={{ background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => toggle(node.id)}>
              ▶
            </button>
          ) : (
            <span style={{ width: 18, flexShrink: 0 }} />
          )}
          <div className="grow" style={{ minWidth: 0, cursor: hasChildren ? 'pointer' : 'default' }} onClick={() => hasChildren && toggle(node.id)}>
            <div className={`t-title ${deva ? 'deva' : ''}`} lang={deva ? 'hi' : 'en'}>
              {lbl.text}
              {lbl.source === 'rendering' && <span className="chip" style={{ marginLeft: 6 }}>EN rendering</span>}
            </div>
            {showOfficialHindi && officialHi && lang === 'en' && (
              <div className="tiny muted deva" lang="hi">{officialHi}</div>
            )}
          </div>
          <div className="t-right">
            {pyqs.slice(0, 2).map((link, i) => (
              <button
                key={i}
                className="chip click accent"
                onClick={() => navigate(`/topic/${encodeURIComponent(link.subject)}${link.topic ? `||${encodeURIComponent(link.topic)}` : ''}`)}
              >
                PYQ: {link.topic || link.subject}
              </button>
            ))}
            <button className="btn xs ghost" onClick={() => void cycle(node)}>
              <StatusChip status={status} />
            </button>
          </div>
        </div>
        {hasChildren && open && (
          <div className="tree-children">{node.childIds.map((cid) => renderNode(cid, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>MPPSC 2026 Official Syllabus</h1>
          <div className="sub">
            {summary.done}/{summary.total} topics done ({summary.pct}%) · {summary.revised} revised · Prelims & Mains
          </div>
        </div>
        <div className="page-actions">
          <input className="input input-sm" style={{ width: 220 }} placeholder="Search EN / हिन्दी…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="seg">
            {(['all', 'prelims', 'mains'] as const).map((f) => (
              <button key={f} className={examFilter === f ? 'active' : ''} onClick={() => setExamFilter(f)}>
                {f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
          <div className="seg">
            <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>EN</button>
            <button className={lang === 'hi' ? 'active' : ''} onClick={() => setLang('hi')}>हिन्दी</button>
          </div>
          {lang === 'en' && (
            <button className="btn sm" onClick={() => setShowOfficialHindi((v) => !v)}>
              {showOfficialHindi ? 'Hide Official HI' : 'Show Official HI'}
            </button>
          )}
        </div>
      </div>

      {exams.map((ex) => (
        <Card key={ex.id} className="tree-paper card-pad">
          {renderNode(ex.id, 0)}
        </Card>
      ))}
    </>
  );
}
