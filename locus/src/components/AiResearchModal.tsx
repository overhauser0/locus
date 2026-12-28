'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, Sparkles, X, XCircle } from 'lucide-react';
import { formatDistance, type AiResearchJob, type Classroom, type Competitor } from '@locus/shared';
import { locusApi } from '@/lib/api';
import { hasFormChanges, useBackdropCloseGuard } from '@/lib/modal-dirty';

interface AiResearchModalProps {
  open: boolean;
  classrooms: Classroom[];
  draftCompetitors: Competitor[];
  mapCenter: { lat: number; lng: number };
  defaultRadius: number;
  onRefreshData: () => Promise<void>;
  onFocusCompetitor: (id: string) => void;
  onClose: () => void;
}

export default function AiResearchModal({
  open,
  classrooms,
  draftCompetitors,
  mapCenter,
  defaultRadius,
  onRefreshData,
  onFocusCompetitor,
  onClose,
}: AiResearchModalProps) {
  const [targetMode, setTargetMode] = useState<'center' | 'classroom'>('classroom');
  const [selectedClsId, setSelectedClsId] = useState<string>('');
  const [areaLabel, setAreaLabel] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(defaultRadius);
  const [promptExtra, setPromptExtra] = useState('');
  const [baseline, setBaseline] = useState({
    targetMode: 'classroom' as 'center' | 'classroom',
    selectedClsId: '',
    areaLabel: '',
    radiusMeters: defaultRadius,
    promptExtra: '',
  });
  const [jobs, setJobs] = useState<AiResearchJob[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const initialClsId = selectedClsId || classrooms[0]?.id || '';
    const initialLabel =
      !selectedClsId && classrooms.length > 0 ? classrooms[0].name : areaLabel;
    setRadiusMeters(defaultRadius);
    if (classrooms.length > 0 && !selectedClsId) {
      setSelectedClsId(initialClsId);
      setAreaLabel(initialLabel);
    }
    setBaseline({
      targetMode,
      selectedClsId: initialClsId,
      areaLabel: initialLabel,
      radiusMeters: defaultRadius,
      promptExtra,
    });
    locusApi
      .getAiJobs()
      .then((res) => setJobs(res.jobs))
      .catch(() => {});
    // Only reset baseline snapshot when modal opens or default inputs change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, classrooms, defaultRadius]);

  // Poll running jobs every 2.5s
  useEffect(() => {
    if (!open) return;
    const hasRunning = jobs.some((j) => j.status === 'queued' || j.status === 'running');
    if (!hasRunning) return;

    const timer = setInterval(async () => {
      try {
        const res = await locusApi.getAiJobs();
        setJobs(res.jobs);
        const stillRunning = res.jobs.some((j) => j.status === 'queued' || j.status === 'running');
        if (!stillRunning) {
          await onRefreshData();
        }
      } catch {
        // ignore transient poll failure
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [open, jobs, onRefreshData]);

  const hasUnsavedEdits = hasFormChanges(baseline, {
    targetMode,
    selectedClsId,
    areaLabel,
    radiusMeters,
    promptExtra,
  });
  const backdropProps = useBackdropCloseGuard(hasUnsavedEdits || submitting, onClose);

  if (!open) return null;

  const handleStartResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      let lat = mapCenter.lat;
      let lng = mapCenter.lng;
      let label = areaLabel.trim();

      if (targetMode === 'classroom') {
        const cls = classrooms.find((c) => c.id === selectedClsId);
        if (!cls) throw new Error('対象教室を選択してください');
        lat = cls.lat;
        lng = cls.lng;
        if (!label) label = `${cls.name}（${cls.address || ''}）`;
      } else if (!label) {
        label = `地図中心 (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
      }

      const { job } = await locusApi.startAiResearch({
        area_label: label,
        center_lat: lat,
        center_lng: lng,
        radius_meters: radiusMeters,
        prompt_extra: promptExtra.trim(),
      });
      setJobs((prev) => [job, ...prev]);
      setBaseline({
        targetMode,
        selectedClsId,
        areaLabel,
        radiusMeters,
        promptExtra,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI調査の開始に失敗しました');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id: string) => {
    await locusApi.approveCompetitor(id);
    await onRefreshData();
  };

  const handleReject = async (id: string) => {
    await locusApi.rejectCompetitor(id);
    await onRefreshData();
  };

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      {...backdropProps}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-purple-600" />
            <h2 className="text-base font-extrabold text-slate-900">
              AI他塾エリア調査 ＆ 承認待ちレビュー
            </h2>
            {hasUnsavedEdits && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                編集中
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* New Research Form */}
          <form
            onSubmit={handleStartResearch}
            className="space-y-3 rounded-xl border border-purple-200/80 bg-purple-50/40 p-4"
          >
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  checked={targetMode === 'classroom'}
                  onChange={() => setTargetMode('classroom')}
                />
                登録教室・候補の周辺を調査
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  checked={targetMode === 'center'}
                  onChange={() => setTargetMode('center')}
                />
                現在の地図中心を調査
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {targetMode === 'classroom' ? (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">基準にする拠点</label>
                  <select
                    value={selectedClsId}
                    onChange={(e) => {
                      setSelectedClsId(e.target.value);
                      const found = classrooms.find((c) => c.id === e.target.value);
                      if (found) setAreaLabel(found.address || found.name);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                  >
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.status !== '教室' ? `[${c.status}] ` : ''}
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">エリア名</label>
                  <input
                    type="text"
                    value={areaLabel}
                    onChange={(e) => setAreaLabel(e.target.value)}
                    placeholder="例：福岡市早良区西新 周辺"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">調査半径</label>
                <select
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                >
                  {[1000, 1500, 2000, 3000, 5000].map((r) => (
                    <option key={r} value={r}>
                      半径 {formatDistance(r)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                追加の調査条件（任意）
              </label>
              <input
                type="text"
                value={promptExtra}
                onChange={(e) => setPromptExtra(e.target.value)}
                placeholder="例：個別指導塾を中心に／中学生向け集団塾を重視"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-purple-700 py-2.5 text-xs font-extrabold text-white transition hover:bg-purple-800 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              AIエージェントで他塾を調査（承認待ちとして登録）
            </button>
          </form>

          {/* Draft Approval Queue */}
          <div>
            <h3 className="mb-2 text-xs font-extrabold text-slate-800">
              AI検出・承認待ちの他塾（{draftCompetitors.length}件）
            </h3>
            {draftCompetitors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                承認待ちの他塾はありません
              </div>
            ) : (
              <div className="space-y-2">
                {draftCompetitors.map((comp) => (
                  <div
                    key={comp.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50/40 px-3.5 py-2.5"
                  >
                    <div
                      className="min-w-0 flex-1 cursor-pointer"
                      onClick={() => {
                        onClose();
                        onFocusCompetitor(comp.id);
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                          AI検出
                        </span>
                        <span className="min-w-0 truncate text-xs font-extrabold text-slate-900">
                          {comp.name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                          {comp.style}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-slate-500">
                        {comp.address || '住所なし'}
                        {comp.memo ? ` — ${comp.memo}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApprove(comp.id)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-green-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-green-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                        確定
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(comp.id)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        却下
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Job History */}
          <div>
            <h3 className="mb-2 text-xs font-extrabold text-slate-800">最近のAI調査ジョブ</h3>
            {jobs.length === 0 ? (
              <div className="text-xs text-slate-400">まだ実行履歴がありません</div>
            ) : (
              <div className="space-y-1.5">
                {jobs.slice(0, 8).map((j) => (
                  <div
                    key={j.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">
                        {j.area_label}（半径 {formatDistance(j.radius_meters)}）
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          j.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-700'
                            : j.status === 'failed'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-blue-100 text-blue-700'
                        }`}
                      >
                        {j.status === 'running' || j.status === 'queued'
                          ? '調査中...'
                          : j.status === 'completed'
                            ? `完了 (+${j.inserted_count}件)`
                            : 'エラー'}
                      </span>
                    </div>
                    {j.summary && <p className="mt-1 text-[11px] text-slate-600">{j.summary}</p>}
                    {j.error_message && (
                      <p className="mt-1 text-[11px] font-semibold text-red-600">
                        {j.error_message}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
