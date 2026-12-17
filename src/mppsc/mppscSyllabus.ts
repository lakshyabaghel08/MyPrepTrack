import type { MppscSyllabusProgressRow, MppscSyllabusStatus } from '../types';

export interface MppscWordingPair {
  hi?: string | null;
  en?: string | null;
}

export interface MppscNode {
  id: string;
  kind: 'exam' | 'paper' | 'part' | 'section' | 'unit' | 'group' | 'topic';
  number?: string | number | null;
  code?: string | null;
  side?: string | null;
  marker?: string | null;
  scope?: string | null;
  titles?: MppscWordingPair;
  text?: MppscWordingPair;
  parentId: string | null;
  examId: string;
  paperId: string | null;
  childIds: string[];
  topicCount: number;
  translation?: {
    title?: { en?: string; hi?: string };
    text?: { en?: string; hi?: string };
  } | null;
}

export interface MppscSyllabusModel {
  nodes: Map<string, MppscNode>;
  exams: MppscNode[];
  pyqLinks: Record<string, Array<{ subject: string; topic?: string; label?: string }>>;
  connections: Array<{ title?: string; description?: string; nodes?: string[] }>;
  revisionGroups: Array<{ title?: string; nodes?: string[]; note?: string }>;
  guideHeadings: Record<string, { title?: string; note?: string }>;
}

const SYLLABUS_PATHS = {
  official: './data/syllabus/mppsc-2026-syllabus.json',
  pyqLinks: './data/syllabus/pyq-links.json',
  translations: './data/syllabus/translations/en.json',
  guides: [
    './data/syllabus/study-guide/prelims.json',
    './data/syllabus/study-guide/mains-papers-1-2.json',
    './data/syllabus/study-guide/mains-papers-3-4.json',
    './data/syllabus/study-guide/mains-papers-5-6.json',
  ],
};

let cachedModel: MppscSyllabusModel | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  return res.json() as Promise<T>;
}

export async function loadMppscSyllabus(): Promise<MppscSyllabusModel> {
  if (cachedModel) return cachedModel;
  const [official, pyqLinks, translations, ...guides] = await Promise.all([
    fetchJson<{ exams: Array<Record<string, unknown>> }>(SYLLABUS_PATHS.official),
    fetchJson<Record<string, Array<{ subject: string; topic?: string; label?: string }>>>(SYLLABUS_PATHS.pyqLinks).catch(() => ({})),
    fetchJson<{ entries?: Record<string, MppscNode['translation']> }>(SYLLABUS_PATHS.translations).catch(() => ({
      entries: {} as Record<string, MppscNode['translation']>,
    })),
    ...SYLLABUS_PATHS.guides.map((g) => fetchJson<Record<string, unknown>>(g).catch(() => ({} as Record<string, unknown>))),
  ]);

  const rendered = translations?.entries || {};
  const nodes = new Map<string, MppscNode>();
  const addNode = (node: MppscNode) => {
    node.translation = rendered[node.id] || null;
    nodes.set(node.id, node);
    return node;
  };

  const makeTopic = (t: Record<string, unknown>, parent: MppscNode): MppscNode =>
    addNode({
      id: String(t.id),
      kind: 'topic',
      titles: t.text as MppscWordingPair,
      text: t.text as MppscWordingPair,
      parentId: parent.id,
      examId: parent.examId,
      paperId: parent.paperId,
      childIds: [],
      topicCount: 0,
    });

  const makeGroup = (g: Record<string, unknown>, parent: MppscNode): MppscNode => {
    const topics = (g.topics as Array<Record<string, unknown>>) || [];
    const node = addNode({
      id: String(g.id),
      kind: 'group',
      titles: g.titles as MppscWordingPair,
      parentId: parent.id,
      examId: parent.examId,
      paperId: parent.paperId,
      childIds: [],
      topicCount: topics.length,
    });
    node.childIds = topics.map((t) => makeTopic(t, node).id);
    return node;
  };

  const makeUnit = (u: Record<string, unknown>, parent: MppscNode): MppscNode => {
    const groups = (u.groups as Array<Record<string, unknown>>) || [];
    const topics = (u.topics as Array<Record<string, unknown>>) || [];
    const node = addNode({
      id: String(u.id),
      kind: 'unit',
      number: u.number as string | number | null,
      marker: (u.marker as string) || null,
      scope: (u.scope as string) || null,
      titles: u.titles as MppscWordingPair,
      parentId: parent.id,
      examId: parent.examId,
      paperId: parent.paperId,
      childIds: [],
      topicCount: topics.length + groups.reduce((s, g) => s + ((g.topics as unknown[])?.length || 0), 0),
    });
    node.childIds = [...groups.map((g) => makeGroup(g, node).id), ...topics.map((t) => makeTopic(t, node).id)];
    return node;
  };

  const makeSection = (sec: Record<string, unknown>, parent: MppscNode): MppscNode => {
    const topics = (sec.topics as Array<Record<string, unknown>>) || [];
    const node = addNode({
      id: String(sec.id),
      kind: 'section',
      number: sec.number as string | number | null,
      titles: sec.titles as MppscWordingPair,
      parentId: parent.id,
      examId: parent.examId,
      paperId: parent.paperId,
      childIds: [],
      topicCount: topics.length,
    });
    node.childIds = topics.map((t) => makeTopic(t, node).id);
    return node;
  };

  const exams: MppscNode[] = (official.exams || []).map((ex) => {
    const exNode = addNode({
      id: String(ex.id),
      kind: 'exam',
      titles: ex.titles as MppscWordingPair,
      parentId: null,
      examId: String(ex.id),
      paperId: null,
      childIds: [],
      topicCount: 0,
    });
    const papers = ((ex.papers as Array<Record<string, unknown>>) || []).map((p) => {
      const pNode = addNode({
        id: String(p.id),
        kind: 'paper',
        code: (p.code as string) || null,
        number: (p.number as string | number) || null,
        titles: p.titles as MppscWordingPair,
        parentId: exNode.id,
        examId: exNode.id,
        paperId: String(p.id),
        childIds: [],
        topicCount: 0,
      });
      if (Array.isArray(p.parts)) {
        pNode.childIds = (p.parts as Array<Record<string, unknown>>).map((pt) => {
          const ptNode = addNode({
            id: String(pt.id),
            kind: 'part',
            side: (pt.side as string) || null,
            titles: pt.titles as MppscWordingPair,
            parentId: pNode.id,
            examId: exNode.id,
            paperId: pNode.id,
            childIds: [],
            topicCount: 0,
          });
          ptNode.childIds = ((pt.units as Array<Record<string, unknown>>) || []).map((u) => makeUnit(u, ptNode).id);
          return ptNode.id;
        });
      } else if (Array.isArray(p.units)) {
        pNode.childIds = (p.units as Array<Record<string, unknown>>).map((u) => makeUnit(u, pNode).id);
      } else if (Array.isArray(p.sections)) {
        pNode.childIds = (p.sections as Array<Record<string, unknown>>).map((s) => makeSection(s, pNode).id);
      }
      return pNode.id;
    });
    exNode.childIds = papers;
    return exNode;
  });

  cachedModel = {
    nodes,
    exams,
    pyqLinks: pyqLinks || {},
    connections: guides.flatMap((g) => (g.connections as MppscSyllabusModel['connections']) || []),
    revisionGroups: guides.flatMap((g) => (g.revisionGroups as MppscSyllabusModel['revisionGroups']) || []),
    guideHeadings: Object.assign({}, ...guides.map((g) => (g.headings as MppscSyllabusModel['guideHeadings']) || {})),
  };
  return cachedModel;
}

export function mppscNodeLabel(node: MppscNode, lang: 'en' | 'hi' = 'en'): { text: string; source: 'official' | 'rendering' | 'hindi' | 'fallback' } {
  const pair = node.text || node.titles;
  if (!pair) return { text: fallbackLabel(node), source: 'fallback' };
  if (lang === 'hi') {
    if (pair.hi) return { text: pair.hi, source: 'official' };
    if (pair.en) return { text: pair.en, source: 'official' };
  } else {
    if (pair.en) return { text: pair.en, source: 'official' };
    const r = node.text ? node.translation?.text?.en : node.translation?.title?.en;
    if (r) return { text: r, source: 'rendering' };
    if (pair.hi) return { text: pair.hi, source: 'hindi' };
  }
  return { text: fallbackLabel(node), source: 'fallback' };
}

function fallbackLabel(node: MppscNode): string {
  if (node.kind === 'unit') return node.number ? `Unit ${node.number}` : 'Unit';
  if (node.kind === 'part') return node.side ? `Part ${node.side.toUpperCase()}` : 'Part';
  if (node.kind === 'paper') return node.number ? `Paper ${node.number}` : 'Paper';
  return node.id;
}

export function effectiveNodeStatus(
  model: MppscSyllabusModel,
  nodeId: string,
  progress: Record<string, MppscSyllabusProgressRow>,
): MppscSyllabusStatus {
  const node = model.nodes.get(nodeId);
  if (!node) return progress[nodeId]?.status ?? 'not_started';
  if (!node.childIds.length) {
    // Leaf: own status or nearest ancestor mark
    let cur: MppscNode | undefined = node;
    while (cur) {
      const own = progress[cur.id]?.status;
      if (own && own !== 'not_started') return own;
      cur = cur.parentId ? model.nodes.get(cur.parentId) : undefined;
    }
    return 'not_started';
  }
  const leaves = collectLeafIds(model, nodeId);
  if (!leaves.length) return progress[nodeId]?.status ?? 'not_started';
  const statuses = leaves.map((lid) => effectiveNodeStatus(model, lid, progress));
  if (statuses.every((s) => s === 'revised')) return 'revised';
  if (statuses.every((s) => s === 'completed' || s === 'revised')) return 'completed';
  if (statuses.every((s) => s === 'not_started')) return 'not_started';
  return 'in_progress';
}

export function collectLeafIds(model: MppscSyllabusModel, rootId: string): string[] {
  const out: string[] = [];
  const walk = (id: string) => {
    const n = model.nodes.get(id);
    if (!n) return;
    if (!n.childIds.length) {
      out.push(id);
      return;
    }
    n.childIds.forEach(walk);
  };
  walk(rootId);
  return out;
}

export function nextMppscStatus(status: MppscSyllabusStatus): MppscSyllabusStatus {
  switch (status) {
    case 'not_started': return 'in_progress';
    case 'in_progress': return 'completed';
    case 'completed': return 'revised';
    default: return 'not_started';
  }
}

export function mppscSummaryStats(
  model: MppscSyllabusModel,
  progress: Record<string, MppscSyllabusProgressRow>,
  rootId?: string,
) {
  const roots = rootId ? [rootId] : model.exams.map((e) => e.id);
  const leafIds = roots.flatMap((r) => collectLeafIds(model, r));
  let done = 0;
  let revised = 0;
  let inProgress = 0;
  for (const id of leafIds) {
    const st = effectiveNodeStatus(model, id, progress);
    if (st === 'revised') { done += 1; revised += 1; }
    else if (st === 'completed') done += 1;
    else if (st === 'in_progress') inProgress += 1;
  }
  const total = leafIds.length;
  return { total, done, revised, inProgress, pct: total ? Math.round((done / total) * 100) : 0 };
}
