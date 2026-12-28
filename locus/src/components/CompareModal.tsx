'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import {
  buildCsvWithBom,
  formatDistance,
  formatDistanceExact,
  type ClassroomStatus,
  type ComparisonRow,
  type OwnerType,
} from '@locus/shared';
import { locusApi } from '@/lib/api';
import { useBackdropCloseGuard } from '@/lib/modal-dirty';

interface CompareModalProps {
  open: boolean;
  radiusMeters: number;
  visibleOwners: Set<OwnerType>;
  onChangeRadius: (r: number) => void;
  onSelectClassroom: (id: string) => void;
  onClose: () => void;
}

type SortKey =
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

export default function CompareModal({
  open,
  radiusMeters,
  visibleOwners,
  onChangeRadius,
  onSelectClassroom,
  onClose,
}: CompareModalProps) {
  const [rows, setRows] = useState<ComparisonRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | ClassroomStatus>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'total_schools',
    dir: 'desc',
  });

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    locusApi
      .getComparison(radiusMeters, Array.from(visibleOwners))
      .then((res) => setRows(res.rows))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [open, radiusMeters, visibleOwners]);

  const sortedRows = useMemo(() => {
    const filtered = rows.filter((r) => statusFilter === 'all' || r.status === statusFilter);
    const mul = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = a[sort.key];
      const vb = b[sort.key];
      if (typeof va === 'string' && typeof vb === 'string') {
        return va.localeCompare(vb, 'ja') * mul;
      }
      const na = va === null ? Infinity : Number(va);
      const nb = vb === null ? Infinity : Number(vb);
      if (na === nb) return a.name.localeCompare(b.name, 'ja');
      return (na - nb) * mul;
    });
  }, [rows, statusFilter, sort]);

  const backdropProps = useBackdropCloseGuard(false, onClose);

  if (!open) return null;

  const toggleSort = (key: SortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : {
            key,
            dir:
              key === 'name' || key === 'status' || key.startsWith('nearest') ? 'asc' : 'desc',
          },
    );
  };

  const handleExportCsv = () => {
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
      sortedRows.map((r) => [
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
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `locus_comparison_${rLabel}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const th = (key: SortKey, label: string, num = true) => (
    <th
      onClick={() => toggleSort(key)}
      className={`sticky top-0 z-10 cursor-pointer whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] font-extrabold text-slate-600 select-none hover:bg-slate-100 ${num ? 'text-right' : 'text-left'}`}
    >
      {label}
      {sort.key === key && (
        <span className="ml-1 text-[9px] text-blue-600">{sort.dir === 'asc' ? '▲' : '▼'}</span>
      )}
    </th>
  );

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      {...backdropProps}
    >
      <div className="flex max-h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-extrabold text-slate-900">商圏比較テーブル（学校・他塾）</h2>
            <select
              value={radiusMeters}
              onChange={(e) => onChangeRadius(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-800"
            >
              {[500, 1000, 1500, 2000, 3000, 5000].map((r) => (
                <option key={r} value={r}>
                  半径 {formatDistance(r)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
          <div className="flex gap-1.5">
            {(['all', '教室', '候補', '閉校'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                  statusFilter === st
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                }`}
              >
                {st === 'all' ? 'すべて' : st}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            比較表CSV書き出し（Excel用）
          </button>
        </div>

        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">集計中...</div>
          ) : (
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  {th('name', '教室名', false)}
                  {th('status', '区分', false)}
                  {th('es', '小')}
                  {th('js', '中')}
                  {th('hs', '高')}
                  {th('other', '義/等')}
                  {th('total_schools', '学校計')}
                  {th('total_students', '生徒数計')}
                  {th('competitor_active', '他塾')}
                  {th('nearest_classroom_meters', '最寄り教室')}
                  {th('nearest_closed_meters', '最寄り閉校')}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => {
                      onClose();
                      onSelectClassroom(r.id);
                    }}
                    className="cursor-pointer border-b border-slate-100 hover:bg-slate-50"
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
                    <td className="px-3 py-2.5">
                      {r.status === '教室' ? (
                        <span className="font-semibold text-slate-500">教室</span>
                      ) : (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white ${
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
                          <div className="text-[10px] text-slate-400">{r.nearest_closed_name}</div>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
