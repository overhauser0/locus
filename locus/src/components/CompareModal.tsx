'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildCsvWithBom,
  formatDistance,
  formatDistanceExact,
  type Classroom,
  type ClassroomStatus,
  type ComparisonRow,
  type Competitor,
  type CompetitorStatus,
  type CompetitorStyle,
  type OwnerType,
} from '@locus/shared';
import { locusApi } from '@/lib/api';

export type TableModalTab = 'comparison' | 'classrooms' | 'competitors';

interface CompareModalProps {
  open: boolean;
  activeTab: TableModalTab;
  onChangeTab: (tab: TableModalTab) => void;
  classrooms: Classroom[];
  competitors: Competitor[];
  radiusMeters: number;
  visibleOwners: Set<OwnerType>;
  onChangeRadius: (r: number) => void;
  onSelectClassroom: (id: string) => void;
  onSelectCompetitor: (id: string) => void;
  onAddClassroom: () => void;
  onEditClassroom: (cls: Classroom) => void;
  onDeleteClassroom: (cls: Classroom) => Promise<void>;
  onAddCompetitor: () => void;
  onEditCompetitor: (comp: Competitor) => void;
  onDeleteCompetitor: (comp: Competitor) => Promise<void>;
  onClose: () => void;
}

type ComparisonSortKey =
  | 'name'
  | 'status'
  | 'es'
  | 'js'
  | 'hs'
  | 'other'
  | 'total_schools'
  | 'total_students'
  | 'competitor_active'
  | 'nearest_classroom_meters'
  | 'nearest_closed_meters';

type ClassroomSortKey = 'name' | 'status' | 'address' | 'memo';
type CompetitorSortKey = 'name' | 'brand' | 'style' | 'status' | 'address';

const COMPETITOR_STATUS_META: Record<
  CompetitorStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  active: { label: '確定', badgeClass: 'bg-purple-600 text-white', dotClass: 'bg-purple-600' },
  ai_draft: {
    label: 'AI承認待ち',
    badgeClass: 'bg-orange-500 text-white',
    dotClass: 'bg-orange-500',
  },
  closed: { label: '閉校', badgeClass: 'bg-slate-400 text-white', dotClass: 'bg-slate-400' },
  rejected: { label: '却下', badgeClass: 'bg-slate-300 text-slate-700', dotClass: 'bg-slate-300' },
};

const downloadCsv = (filename: string, csv: string) => {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function CompareModal({
  open,
  activeTab,
  onChangeTab,
  classrooms,
  competitors,
  radiusMeters,
  visibleOwners,
  onChangeRadius,
  onSelectClassroom,
  onSelectCompetitor,
  onAddClassroom,
  onEditClassroom,
  onDeleteClassroom,
  onAddCompetitor,
  onEditCompetitor,
  onDeleteCompetitor,
  onClose,
}: CompareModalProps) {
  const [rows, setRows] = useState<ComparisonRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Filters
  const [clsStatusFilter, setClsStatusFilter] = useState<'all' | ClassroomStatus>('all');
  const [compStatusFilter, setCompStatusFilter] = useState<'all' | 'active' | 'ai_draft' | 'closed'>(
    'all',
  );
  const [compStyleFilter, setCompStyleFilter] = useState<'all' | CompetitorStyle>('all');
  const [query, setQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Sorts
  const [compSort, setCompSort] = useState<{ key: ComparisonSortKey; dir: 'asc' | 'desc' }>({
    key: 'total_schools',
    dir: 'desc',
  });
  const [clsSort, setClsSort] = useState<{ key: ClassroomSortKey; dir: 'asc' | 'desc' }>({
    key: 'name',
    dir: 'asc',
  });
  const [competitorSort, setCompetitorSort] = useState<{
    key: CompetitorSortKey;
    dir: 'asc' | 'desc';
  }>({
    key: 'name',
    dir: 'asc',
  });

  const classroomById = useMemo(
    () => new Map(classrooms.map((c) => [c.id, c])),
    [classrooms],
  );

  // Load comparison metrics when modal is open on the comparison tab (and refresh on data edits)
  useEffect(() => {
    if (!open || activeTab !== 'comparison') return;
    let cancelled = false;
    setLoading(true);
    locusApi
      .getComparison(radiusMeters, Array.from(visibleOwners))
      .then((res) => {
        if (!cancelled) setRows(res.rows);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, activeTab, radiusMeters, visibleOwners, classrooms, competitors]);

  const normalizedQuery = query.trim().toLowerCase();

  const sortedComparisonRows = useMemo(() => {
    const filtered = rows.filter((r) => {
      if (clsStatusFilter !== 'all' && r.status !== clsStatusFilter) return false;
      if (normalizedQuery) {
        const hay = `${r.name} ${r.address} ${r.memo}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
    const mul = compSort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = a[compSort.key];
      const vb = b[compSort.key];
      if (typeof va === 'string' && typeof vb === 'string') {
        return va.localeCompare(vb, 'ja') * mul;
      }
      const na = va === null ? Infinity : Number(va);
      const nb = vb === null ? Infinity : Number(vb);
      if (na === nb) return a.name.localeCompare(b.name, 'ja');
      return (na - nb) * mul;
    });
  }, [rows, clsStatusFilter, normalizedQuery, compSort]);

  const sortedClassrooms = useMemo(() => {
    const filtered = classrooms.filter((c) => {
      if (clsStatusFilter !== 'all' && c.status !== clsStatusFilter) return false;
      if (normalizedQuery) {
        const hay = `${c.name} ${c.address} ${c.memo}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
    const mul = clsSort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const cmp = a[clsSort.key].localeCompare(b[clsSort.key], 'ja');
      if (cmp !== 0) return cmp * mul;
      return a.name.localeCompare(b.name, 'ja');
    });
  }, [classrooms, clsStatusFilter, normalizedQuery, clsSort]);

  const sortedCompetitors = useMemo(() => {
    const filtered = competitors.filter((c) => {
      if (compStatusFilter !== 'all' && c.status !== compStatusFilter) return false;
      if (compStyleFilter !== 'all' && c.style !== compStyleFilter) return false;
      if (normalizedQuery) {
        const hay = `${c.name} ${c.brand} ${c.style} ${c.address} ${c.memo}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
    const mul = competitorSort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const cmp = a[competitorSort.key].localeCompare(b[competitorSort.key], 'ja');
      if (cmp !== 0) return cmp * mul;
      return a.name.localeCompare(b.name, 'ja');
    });
  }, [competitors, compStatusFilter, compStyleFilter, normalizedQuery, competitorSort]);

  if (!open) return null;

  const toggleComparisonSort = (key: ComparisonSortKey) => {
    setCompSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : {
            key,
            dir:
              key === 'name' || key === 'status' || key.startsWith('nearest') ? 'asc' : 'desc',
          },
    );
  };

  const toggleClassroomSort = (key: ClassroomSortKey) => {
    setClsSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
  };

  const toggleCompetitorSort = (key: CompetitorSortKey) => {
    setCompetitorSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
  };

  const handleDeleteClassroomClick = async (cls: Classroom) => {
    if (deletingId) return;
    if (!confirm(`「${cls.name}」を削除しますか？`)) return;
    setDeletingId(cls.id);
    try {
      await onDeleteClassroom(cls);
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteCompetitorClick = async (comp: Competitor) => {
    if (deletingId) return;
    if (!confirm(`「${comp.name}」を削除しますか？`)) return;
    setDeletingId(comp.id);
    try {
      await onDeleteCompetitor(comp);
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportComparisonCsv = () => {
    const rLabel = formatDistance(radiusMeters);
    const csv = buildCsvWithBom(
      [
        '教室名',
        '区分',
        '住所',
        '商圏半径',
        '小学校',
        '中学校',
        '高校',
        '義務・中等',
        '学校合計',
        '登録済生徒数計',
        '生徒数取得校数',
        '公立',
        '私立',
        '国立',
        '他塾(確定)',
        '他塾(AI未承認)',
        '最寄り教室',
        '最寄り教室距離(km)',
        '最寄り閉校',
        '最寄り閉校距離(km)',
        'メモ',
      ],
      sortedComparisonRows.map((r) => [
        r.name,
        r.status,
        r.address,
        rLabel,
        r.es,
        r.js,
        r.hs,
        r.other,
        r.total_schools,
        r.total_students,
        r.known_student_schools,
        r.pub,
        r.prv,
        r.nat,
        r.competitor_active,
        r.competitor_draft,
        r.nearest_classroom_name || '',
        r.nearest_classroom_meters !== null ? (r.nearest_classroom_meters / 1000).toFixed(2) : '',
        r.nearest_closed_name || '',
        r.nearest_closed_meters !== null ? (r.nearest_closed_meters / 1000).toFixed(2) : '',
        r.memo,
      ]),
    );
    downloadCsv(`locus_comparison_${rLabel}.csv`, csv);
  };

  const handleExportClassroomsCsv = () => {
    const csv = buildCsvWithBom(
      ['教室名', '区分', '住所', '緯度', '経度', 'メモ'],
      sortedClassrooms.map((c) => [c.name, c.status, c.address, c.lat, c.lng, c.memo]),
    );
    downloadCsv('locus_classrooms.csv', csv);
  };

  const handleExportCompetitorsCsv = () => {
    const csv = buildCsvWithBom(
      ['校舎名', 'ブランド', '指導形態', 'ステータス', '対象学年', '住所', '緯度', '経度', '公式サイトURL', 'メモ'],
      sortedCompetitors.map((c) => [
        c.name,
        c.brand,
        c.style,
        COMPETITOR_STATUS_META[c.status]?.label || c.status,
        c.target_grades.join('・'),
        c.address,
        c.lat,
        c.lng,
        c.website_url || '',
        c.memo,
      ]),
    );
    downloadCsv('locus_competitors.csv', csv);
  };

  const renderSortTh = <K extends string>(
    current: { key: K; dir: 'asc' | 'desc' },
    onSort: (key: K) => void,
    key: K,
    label: string,
    num = false,
  ) => (
    <th
      onClick={() => onSort(key)}
      className={`sticky top-0 z-10 cursor-pointer whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-extrabold text-slate-600 select-none hover:bg-slate-100 ${num ? 'text-right' : 'text-left'}`}
    >
      {label}
      {current.key === key && (
        <span className="ml-1 text-[9px] text-blue-600">{current.dir === 'asc' ? '▲' : '▼'}</span>
      )}
    </th>
  );

  const renderActionTh = () => (
    <th className="sticky top-0 right-0 z-20 whitespace-nowrap border-b border-l border-slate-200 bg-slate-50 px-3 py-2.5 text-right text-[11px] font-extrabold text-slate-600">
      操作
    </th>
  );

  const renderRowActions = (
    id: string,
    onEdit: () => void,
    onDelete: () => void,
  ) => {
    const isDeleting = deletingId === id;
    return (
      <td
        className="sticky right-0 z-[5] whitespace-nowrap border-l border-slate-100 bg-white/95 px-3 py-2 text-right group-hover:bg-slate-50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onEdit}
            disabled={isDeleting}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
          >
            <Pencil className="h-3 w-3" />
            編集
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={isDeleting}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            {isDeleting ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Trash2 className="h-3 w-3" />
            )}
            削除
          </button>
        </div>
      </td>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[86vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header with Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => onChangeTab('comparison')}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                  activeTab === 'comparison'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                商圏比較
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('classrooms')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                  activeTab === 'classrooms'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                教室一覧
                <span className="rounded-full bg-slate-200/80 px-1.5 py-0.2 text-[10px] font-bold text-slate-600">
                  {classrooms.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('competitors')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                  activeTab === 'competitors'
                    ? 'bg-white text-purple-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                他塾一覧
                <span className="rounded-full bg-purple-100 px-1.5 py-0.2 text-[10px] font-bold text-purple-700">
                  {competitors.length}
                </span>
              </button>
            </div>

            {activeTab === 'comparison' && (
              <select
                value={radiusMeters}
                onChange={(e) => onChangeRadius(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
              >
                {[500, 1000, 1500, 2000, 3000, 5000].map((r) => (
                  <option key={r} value={r}>
                    半径 {formatDistance(r)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter, Search, and Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'competitors' ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', 'すべて'],
                      ['active', '確定'],
                      ['ai_draft', 'AI承認待ち'],
                      ['closed', '閉校'],
                    ] as const
                  ).map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setCompStatusFilter(st)}
                      className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold transition ${
                        compStatusFilter === st
                          ? 'border-purple-700 bg-purple-700 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <select
                  value={compStyleFilter}
                  onChange={(e) =>
                    setCompStyleFilter(e.target.value as 'all' | CompetitorStyle)
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700"
                >
                  <option value="all">すべての指導形態</option>
                  {(['個別', '集団', '映像', '併用', '不明'] as const).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {(['all', '教室', '候補', '閉校'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setClsStatusFilter(st)}
                    className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold transition ${
                      clsStatusFilter === st
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    {st === 'all' ? 'すべて' : st}
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  activeTab === 'competitors'
                    ? '校舎名・ブランド・住所で検索...'
                    : '教室名・住所・メモで検索...'
                }
                className="w-52 rounded-lg border border-slate-200 bg-white py-1 pr-7 pl-8 text-xs outline-none focus:border-blue-600"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeTab === 'competitors' ? (
              <>
                <button
                  type="button"
                  onClick={onAddCompetitor}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  他塾を追加
                </button>
                <button
                  type="button"
                  onClick={handleExportCompetitorsCsv}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV書き出し
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onAddClassroom}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  教室を追加
                </button>
                <button
                  type="button"
                  onClick={
                    activeTab === 'comparison'
                      ? handleExportComparisonCsv
                      : handleExportClassroomsCsv
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  {activeTab === 'comparison' ? '比較表CSV書き出し' : 'CSV書き出し'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-auto">
          {activeTab === 'comparison' ? (
            loading ? (
              <div className="py-12 text-center text-sm text-slate-500">集計中...</div>
            ) : sortedComparisonRows.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                該当する教室がありません
              </div>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    {renderSortTh(compSort, toggleComparisonSort, 'name', '教室名')}
                    {renderSortTh(compSort, toggleComparisonSort, 'status', '区分')}
                    {renderSortTh(compSort, toggleComparisonSort, 'es', '小', true)}
                    {renderSortTh(compSort, toggleComparisonSort, 'js', '中', true)}
                    {renderSortTh(compSort, toggleComparisonSort, 'hs', '高', true)}
                    {renderSortTh(compSort, toggleComparisonSort, 'other', '義/等', true)}
                    {renderSortTh(compSort, toggleComparisonSort, 'total_schools', '学校計', true)}
                    {renderSortTh(
                      compSort,
                      toggleComparisonSort,
                      'total_students',
                      '生徒数計',
                      true,
                    )}
                    {renderSortTh(
                      compSort,
                      toggleComparisonSort,
                      'competitor_active',
                      '他塾',
                      true,
                    )}
                    {renderSortTh(
                      compSort,
                      toggleComparisonSort,
                      'nearest_classroom_meters',
                      '最寄り教室',
                      true,
                    )}
                    {renderSortTh(
                      compSort,
                      toggleComparisonSort,
                      'nearest_closed_meters',
                      '最寄り閉校',
                      true,
                    )}
                    {renderActionTh()}
                  </tr>
                </thead>
                <tbody>
                  {sortedComparisonRows.map((r) => {
                    const clsObj: Classroom = classroomById.get(r.id) ?? {
                      id: r.id,
                      name: r.name,
                      status: r.status,
                      address: r.address,
                      memo: r.memo,
                      lat: r.lat,
                      lng: r.lng,
                    };
                    return (
                      <tr
                        key={r.id}
                        onClick={() => {
                          onClose();
                          onSelectClassroom(r.id);
                        }}
                        className="group cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                      >
                        <td className="max-w-[220px] truncate px-3 py-2.5 font-bold text-slate-900">
                          <span
                            className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${
                              r.status === '教室'
                                ? 'bg-yellow-500'
                                : r.status === '候補'
                                  ? 'bg-green-600'
                                  : 'bg-slate-500'
                            }`}
                          />
                          {r.name}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {r.status === '教室' ? (
                            <span className="font-semibold text-slate-500">教室</span>
                          ) : (
                            <span
                              className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white ${
                                r.status === '候補' ? 'bg-green-600' : 'bg-slate-500'
                              }`}
                            >
                              {r.status}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.es}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.js}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.hs}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.other}</td>
                        <td className="px-3 py-2.5 text-right text-sm font-extrabold tabular-nums text-slate-900">
                          {r.total_schools}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {r.known_student_schools > 0 ? (
                            <>
                              <div className="font-extrabold text-blue-700">
                                {r.total_students.toLocaleString('ja-JP')}人
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {r.known_student_schools}/{r.total_schools}校
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-purple-700">
                          {r.competitor_active}
                          {r.competitor_draft > 0 && (
                            <span className="ml-1 text-[10px] text-orange-600">
                              (+{r.competitor_draft})
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {r.nearest_classroom_meters !== null ? (
                            <>
                              <div>{formatDistanceExact(r.nearest_classroom_meters)}</div>
                              <div className="text-[10px] text-slate-400">
                                {r.nearest_classroom_name}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {r.nearest_closed_meters !== null ? (
                            <>
                              <div>{formatDistanceExact(r.nearest_closed_meters)}</div>
                              <div className="text-[10px] text-slate-400">
                                {r.nearest_closed_name}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        {renderRowActions(
                          r.id,
                          () => onEditClassroom(clsObj),
                          () => void handleDeleteClassroomClick(clsObj),
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )
          ) : activeTab === 'classrooms' ? (
            sortedClassrooms.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                該当する教室がありません
              </div>
            ) : (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    {renderSortTh(clsSort, toggleClassroomSort, 'name', '教室名')}
                    {renderSortTh(clsSort, toggleClassroomSort, 'status', '区分')}
                    {renderSortTh(clsSort, toggleClassroomSort, 'address', '住所')}
                    {renderSortTh(clsSort, toggleClassroomSort, 'memo', 'メモ')}
                    {renderActionTh()}
                  </tr>
                </thead>
                <tbody>
                  {sortedClassrooms.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => {
                        onClose();
                        onSelectClassroom(c.id);
                      }}
                      className="group cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                    >
                      <td className="max-w-[260px] truncate px-3 py-2.5 font-bold text-slate-900">
                        <span
                          className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${
                            c.status === '教室'
                              ? 'bg-yellow-500'
                              : c.status === '候補'
                                ? 'bg-green-600'
                                : 'bg-slate-500'
                          }`}
                        />
                        {c.name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {c.status === '教室' ? (
                          <span className="font-semibold text-slate-500">教室</span>
                        ) : (
                          <span
                            className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white ${
                              c.status === '候補' ? 'bg-green-600' : 'bg-slate-500'
                            }`}
                          >
                            {c.status}
                          </span>
                        )}
                      </td>
                      <td
                        className="max-w-[300px] truncate px-3 py-2.5 text-slate-600"
                        title={c.address}
                      >
                        {c.address || <span className="text-slate-300">—</span>}
                      </td>
                      <td
                        className="max-w-[260px] truncate px-3 py-2.5 text-slate-500"
                        title={c.memo}
                      >
                        {c.memo || <span className="text-slate-300">—</span>}
                      </td>
                      {renderRowActions(
                        c.id,
                        () => onEditClassroom(c),
                        () => void handleDeleteClassroomClick(c),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : sortedCompetitors.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              該当する他塾がありません
            </div>
          ) : (
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  {renderSortTh(competitorSort, toggleCompetitorSort, 'name', '校舎名')}
                  {renderSortTh(competitorSort, toggleCompetitorSort, 'brand', 'ブランド')}
                  {renderSortTh(competitorSort, toggleCompetitorSort, 'style', '指導形態')}
                  {renderSortTh(competitorSort, toggleCompetitorSort, 'status', 'ステータス')}
                  {renderSortTh(competitorSort, toggleCompetitorSort, 'address', '住所')}
                  <th className="sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-[11px] font-extrabold text-slate-600">
                    メモ / URL
                  </th>
                  {renderActionTh()}
                </tr>
              </thead>
              <tbody>
                {sortedCompetitors.map((comp) => {
                  const stMeta = COMPETITOR_STATUS_META[comp.status] ?? {
                    label: comp.status,
                    badgeClass: 'bg-slate-400 text-white',
                    dotClass: 'bg-slate-400',
                  };
                  return (
                    <tr
                      key={comp.id}
                      onClick={() => {
                        onClose();
                        onSelectCompetitor(comp.id);
                      }}
                      className="group cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                    >
                      <td className="max-w-[240px] truncate px-3 py-2.5 font-bold text-slate-900">
                        <span
                          className={`mr-2 inline-block h-2.5 w-2.5 rotate-45 ${stMeta.dotClass}`}
                        />
                        {comp.name}
                      </td>
                      <td className="max-w-[140px] truncate px-3 py-2.5 text-slate-600">
                        {comp.brand || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span className="inline-block whitespace-nowrap rounded-full bg-purple-50 px-2 py-0.5 text-[10px] font-extrabold text-purple-700">
                          {comp.style}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold ${stMeta.badgeClass}`}
                        >
                          {stMeta.label}
                        </span>
                      </td>
                      <td
                        className="max-w-[260px] truncate px-3 py-2.5 text-slate-600"
                        title={comp.address}
                      >
                        {comp.address || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="max-w-[220px] px-3 py-2.5 text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <span className="min-w-0 truncate" title={comp.memo}>
                            {comp.memo || <span className="text-slate-300">—</span>}
                          </span>
                          {comp.website_url && (
                            <a
                              href={comp.website_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title="公式サイトを開く"
                              className="shrink-0 text-purple-600 hover:text-purple-800"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                      {renderRowActions(
                        comp.id,
                        () => onEditCompetitor(comp),
                        () => void handleDeleteCompetitorClick(comp),
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
