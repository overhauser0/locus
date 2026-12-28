'use client';

import { useEffect, useState } from 'react';
import { Loader2, LocateFixed, Sparkles, X } from 'lucide-react';
import {
  buildGaccomSearchUrl,
  formatStudentCountLabel,
  getEffectiveStudentCount,
  OWNER_LABELS,
  SCHOOL_TYPE_META,
  type Classroom,
  type ClassroomStatus,
  type Competitor,
  type CompetitorStatus,
  type CompetitorStyle,
  type School,
} from '@locus/shared';
import { locusApi } from '@/lib/api';
import { requestCurrentPosition } from '@/lib/geolocation';
import { hasFormChanges, useBackdropCloseGuard } from '@/lib/modal-dirty';

/* ==================== Classroom Add/Edit Modal ==================== */
export function ClassroomModal({
  open,
  editing,
  preset,
  onSaved,
  onDeleted,
  onClose,
}: {
  open: boolean;
  editing: Classroom | null;
  preset?: { status?: ClassroomStatus; lat?: number; lng?: number } | null;
  onSaved: (cls: Classroom, isNew: boolean) => void;
  onDeleted?: (cls: Classroom) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<ClassroomStatus>('教室');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [memo, setMemo] = useState('');
  const [baseline, setBaseline] = useState({
    name: '',
    status: '教室' as ClassroomStatus,
    address: '',
    lat: '',
    lng: '',
    memo: '',
  });
  const [geoMsg, setGeoMsg] = useState('');
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial = {
      name: editing?.name || '',
      status: editing?.status || preset?.status || ('教室' as ClassroomStatus),
      address: editing?.address || '',
      lat: editing ? String(editing.lat) : preset?.lat ? preset.lat.toFixed(5) : '',
      lng: editing ? String(editing.lng) : preset?.lng ? preset.lng.toFixed(5) : '',
      memo: editing?.memo || '',
    };
    setName(initial.name);
    setStatus(initial.status);
    setAddress(initial.address);
    setLat(initial.lat);
    setLng(initial.lng);
    setMemo(initial.memo);
    setBaseline(initial);
    setGeoMsg('');
  }, [open, editing, preset]);

  const hasUnsavedEdits = hasFormChanges(baseline, {
    name,
    status,
    address,
    lat,
    lng,
    memo,
  });
  const backdropProps = useBackdropCloseGuard(hasUnsavedEdits || saving || locating, onClose);

  if (!open) return null;

  const handleUseCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    setGeoMsg('現在地を取得中...');
    try {
      const loc = await requestCurrentPosition();
      setLat(loc.lat.toFixed(5));
      setLng(loc.lng.toFixed(5));
      setGeoMsg(`現在地を設定しました（誤差 約${Math.round(loc.accuracy)}m）`);
    } catch (err) {
      setGeoMsg(err instanceof Error ? err.message : '現在地の取得に失敗しました');
    } finally {
      setLocating(false);
    }
  };

  const handleGeocode = async () => {
    if (!address.trim()) {
      setGeoMsg('先に住所を入力してください');
      return;
    }
    setGeoMsg('座標を取得中...');
    try {
      const res = await locusApi.geocode(address);
      if (res.found && res.lat !== undefined && res.lng !== undefined) {
        setLat(String(res.lat));
        setLng(String(res.lng));
        setGeoMsg(`取得成功: ${res.title || address}`);
      } else {
        setGeoMsg('住所から座標を取得できませんでした');
      }
    } catch {
      setGeoMsg('座標取得に失敗しました');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numLat = parseFloat(lat);
    const numLng = parseFloat(lng);
    if (!name.trim() || !Number.isFinite(numLat) || !Number.isFinite(numLng)) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        status,
        address: address.trim(),
        memo: memo.trim(),
        lat: numLat,
        lng: numLng,
      };
      if (editing) {
        const res = await locusApi.updateClassroom(editing.id, payload);
        onSaved(res.classroom, false);
      } else {
        const res = await locusApi.createClassroom(payload);
        onSaved(res.classroom, true);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[2100] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      {...backdropProps}
    >
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              {editing ? '教室情報を編集' : '教室を登録'}
            </h2>
            {hasUnsavedEdits && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                未保存
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 overflow-y-auto p-5 text-xs">
          <div>
            <label className="mb-1 block font-bold">教室名 *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">区分 *</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ClassroomStatus)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="教室">教室（黄色ピン）</option>
              <option value="候補">候補（緑ピン）</option>
              <option value="閉校">閉校（グレーピン）</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold">住所</label>
            <div className="flex gap-1.5">
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2"
              />
              <button
                type="button"
                onClick={handleGeocode}
                className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-bold hover:bg-slate-100"
              >
                座標取得
              </button>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                title="現在地の緯度・経度を入力"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
              >
                {locating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5" />
                )}
                現在地
              </button>
            </div>
            {geoMsg && <p className="mt-1 text-[11px] text-slate-500">{geoMsg}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-bold">緯度 *</label>
              <input
                type="number"
                step="0.00001"
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">経度 *</label>
              <input
                type="number"
                step="0.00001"
                required
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-bold">メモ</label>
            <textarea
              rows={2}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="flex items-center justify-between pt-2">
            {editing && onDeleted ? (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  if (!confirm(`「${editing.name}」を削除しますか？`)) return;
                  setSaving(true);
                  try {
                    await onDeleted(editing);
                    onClose();
                  } finally {
                    setSaving(false);
                  }
                }}
                className="rounded-lg border border-red-200 px-3 py-2 font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                削除
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 font-bold">
                キャンセル
              </button>
              <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 font-bold text-white">
                {saving ? '保存中...' : '保存する'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ==================== Competitor (他塾) Modal ==================== */
export function CompetitorModal({
  open,
  editing,
  onSaved,
  onDeleted,
  onClose,
}: {
  open: boolean;
  editing: Competitor | null;
  onSaved: () => Promise<void>;
  onDeleted: () => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [style, setStyle] = useState<CompetitorStyle>('個別');
  const [status, setStatus] = useState<CompetitorStatus>('active');
  const [address, setAddress] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [memo, setMemo] = useState('');
  const [baseline, setBaseline] = useState({
    name: '',
    brand: '',
    style: '個別' as CompetitorStyle,
    status: 'active' as CompetitorStatus,
    address: '',
    websiteUrl: '',
    lat: '',
    lng: '',
    memo: '',
  });
  const [geoMsg, setGeoMsg] = useState('');
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial = {
      name: editing?.name || '',
      brand: editing?.brand || '',
      style: editing?.style || ('個別' as CompetitorStyle),
      status: editing?.status || ('active' as CompetitorStatus),
      address: editing?.address || '',
      websiteUrl: editing?.website_url || '',
      lat: editing ? String(editing.lat) : '',
      lng: editing ? String(editing.lng) : '',
      memo: editing?.memo || '',
    };
    setName(initial.name);
    setBrand(initial.brand);
    setStyle(initial.style);
    setStatus(initial.status);
    setAddress(initial.address);
    setWebsiteUrl(initial.websiteUrl);
    setLat(initial.lat);
    setLng(initial.lng);
    setMemo(initial.memo);
    setBaseline(initial);
    setGeoMsg('');
  }, [open, editing]);

  const hasUnsavedEdits = hasFormChanges(baseline, {
    name,
    brand,
    style,
    status,
    address,
    websiteUrl,
    lat,
    lng,
    memo,
  });
  const backdropProps = useBackdropCloseGuard(hasUnsavedEdits || saving || locating, onClose);

  if (!open) return null;

  const handleUseCurrentLocation = async () => {
    if (locating) return;
    setLocating(true);
    setGeoMsg('現在地を取得中...');
    try {
      const loc = await requestCurrentPosition();
      setLat(loc.lat.toFixed(5));
      setLng(loc.lng.toFixed(5));
      setGeoMsg(`現在地を設定しました（誤差 約${Math.round(loc.accuracy)}m）`);
    } catch (err) {
      setGeoMsg(err instanceof Error ? err.message : '現在地の取得に失敗しました');
    } finally {
      setLocating(false);
    }
  };

  const handleGeocode = async () => {
    if (!address.trim()) return;
    setGeoMsg('座標を取得中...');
    try {
      const res = await locusApi.geocode(address);
      if (res.found && res.lat !== undefined && res.lng !== undefined) {
        setLat(String(res.lat));
        setLng(String(res.lng));
        setGeoMsg('取得成功');
      } else {
        setGeoMsg('見つかりませんでした');
      }
    } catch {
      setGeoMsg('取得失敗');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numLat = parseFloat(lat);
    const numLng = parseFloat(lng);
    if (!name.trim() || !Number.isFinite(numLat) || !Number.isFinite(numLng)) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        brand: brand.trim(),
        style,
        target_grades: editing?.target_grades || [],
        status,
        address: address.trim(),
        website_url: websiteUrl.trim() || null,
        memo: memo.trim(),
        lat: numLat,
        lng: numLng,
      };
      if (editing) await locusApi.updateCompetitor(editing.id, payload);
      else await locusApi.createCompetitor(payload);
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[2100] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      {...backdropProps}
    >
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              {editing ? '他塾情報を編集' : '他塾（競合）を登録'}
            </h2>
            {hasUnsavedEdits && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                未保存
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 overflow-y-auto p-5 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-bold">校舎名 *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例：明光義塾 博多教室"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">ブランド名</label>
              <input
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="例：明光義塾"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-bold">指導形態</label>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value as CompetitorStyle)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                {(['個別', '集団', '映像', '併用', '不明'] as const).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold">ステータス</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CompetitorStatus)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="active">確定（営業中）</option>
                <option value="ai_draft">AI検出（承認待ち）</option>
                <option value="closed">閉校</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block font-bold">住所</label>
            <div className="flex gap-1.5">
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2"
              />
              <button
                type="button"
                onClick={handleGeocode}
                className="shrink-0 whitespace-nowrap rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-bold hover:bg-slate-100"
              >
                座標取得
              </button>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                title="現在地の緯度・経度を入力"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
              >
                {locating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5" />
                )}
                現在地
              </button>
            </div>
            {geoMsg && <p className="mt-1 text-[11px] text-slate-500">{geoMsg}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-bold">緯度 *</label>
              <input
                type="number"
                step="0.00001"
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">経度 *</label>
              <input
                type="number"
                step="0.00001"
                required
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-bold">公式サイトURL</label>
            <input
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">メモ</label>
            <textarea
              rows={2}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="flex items-center justify-between pt-2">
            {editing ? (
              <button
                type="button"
                onClick={async () => {
                  if (!confirm(`「${editing.name}」を削除しますか？`)) return;
                  await locusApi.deleteCompetitor(editing.id);
                  await onDeleted();
                  onClose();
                }}
                className="rounded-lg border border-red-200 px-3 py-2 font-bold text-red-600 hover:bg-red-50"
              >
                削除
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 font-bold">
                キャンセル
              </button>
              <button type="submit" disabled={saving} className="rounded-lg bg-purple-700 px-4 py-2 font-bold text-white">
                {saving ? '保存中...' : '保存する'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ==================== School Note & Direct Gaccom URL Modal ==================== */
export function SchoolNoteModal({
  school,
  onSaved,
  onClose,
}: {
  school: School | null;
  onSaved: (updated: School) => void;
  onClose: () => void;
}) {
  const [gaccomUrl, setGaccomUrl] = useState('');
  const [studentCount, setStudentCount] = useState('');
  const [studentYear, setStudentYear] = useState('');
  const [studentsText, setStudentsText] = useState('');
  const [memo, setMemo] = useState('');
  const [baseline, setBaseline] = useState({
    gaccomUrl: '',
    studentCount: '',
    studentYear: '',
    memo: '',
  });
  const [saving, setSaving] = useState(false);
  const [researching, setResearching] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!school) return;
    const eff = getEffectiveStudentCount(school);
    const initial = {
      gaccomUrl: school.gaccom_url || '',
      studentCount: eff !== null ? String(eff) : '',
      studentYear: school.student_count_year ? String(school.student_count_year) : '',
      memo: school.memo || '',
    };
    setGaccomUrl(initial.gaccomUrl);
    setStudentCount(initial.studentCount);
    setStudentYear(initial.studentYear);
    setStudentsText(school.students_text || '');
    setMemo(initial.memo);
    setBaseline(initial);
    setFeedback(null);
  }, [school]);

  const hasUnsavedEdits = hasFormChanges(baseline, {
    gaccomUrl,
    studentCount,
    studentYear,
    memo,
  });
  const backdropProps = useBackdropCloseGuard(hasUnsavedEdits || saving || researching, onClose);

  if (!school) return null;

  const handleResearch = async () => {
    setResearching(true);
    setFeedback(null);
    try {
      const res = await locusApi.researchSchoolStudents(school.id);
      const updated = res.school;
      const nextUrl = updated.gaccom_url || '';
      const eff = getEffectiveStudentCount(updated);
      const nextCount = eff !== null ? String(eff) : '';
      const nextYear = updated.student_count_year ? String(updated.student_count_year) : '';
      setGaccomUrl(nextUrl);
      setStudentCount(nextCount);
      setStudentYear(nextYear);
      setStudentsText(updated.students_text || '');
      // AI research already persisted these fields; keep any unsaved memo edit protected
      setBaseline((prev) => ({
        ...prev,
        gaccomUrl: nextUrl,
        studentCount: nextCount,
        studentYear: nextYear,
      }));
      onSaved(updated);
      setFeedback({ type: res.found ? 'info' : 'error', text: res.message });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : '生徒数の取得に失敗しました',
      });
    } finally {
      setResearching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const parsedCount = studentCount.trim() === '' ? null : Number(studentCount.trim());
      const parsedYear = studentYear.trim() === '' ? null : Number(studentYear.trim());
      if (
        parsedCount !== null &&
        (!Number.isInteger(parsedCount) || parsedCount < 0 || parsedCount > 100000)
      ) {
        setFeedback({ type: 'error', text: '生徒数は0〜100,000の整数で入力してください' });
        return;
      }
      if (
        parsedYear !== null &&
        (!Number.isInteger(parsedYear) || parsedYear < 1990 || parsedYear > 2100)
      ) {
        setFeedback({ type: 'error', text: '調査年度は1990〜2100の西暦4桁で入力してください' });
        return;
      }

      const nextText =
        parsedCount !== null
          ? formatStudentCountLabel(parsedCount, parsedYear)
          : studentsText.trim() || null;

      const res = await locusApi.patchSchoolNote(school.id, {
        gaccom_url: gaccomUrl.trim() || null,
        student_count: parsedCount,
        student_count_year: parsedCount !== null ? parsedYear : null,
        student_count_source: parsedCount !== null ? 'manual' : null,
        students_text: nextText,
        memo: memo.trim(),
      });
      onSaved(res.school);
      onClose();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : '保存に失敗しました',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[2100] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      {...backdropProps}
    >
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">学校生徒数・メモ・ガッコムURL</h2>
            {hasUnsavedEdits && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                未保存
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 overflow-y-auto p-5 text-xs">
          <div className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900">{school.name}</div>
              <div className="text-[11px] text-slate-500">
                {SCHOOL_TYPE_META[school.school_type].label}（{OWNER_LABELS[school.owner_type]}）・
                {school.address}
              </div>
            </div>
            <button
              type="button"
              onClick={handleResearch}
              disabled={researching}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {researching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {researching ? '取得中...' : 'AIで取得'}
            </button>
          </div>
          {feedback && (
            <div
              className={`rounded-lg border px-3 py-2 text-[11px] font-bold ${
                feedback.type === 'info'
                  ? 'border-blue-200 bg-blue-50 text-blue-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {feedback.text}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-bold">直近の合計生徒数（人）</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={studentCount}
                onChange={(e) => setStudentCount(e.target.value)}
                placeholder="例：682"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">調査年度（西暦）</label>
              <input
                type="number"
                min={1990}
                max={2100}
                value={studentYear}
                onChange={(e) => setStudentYear(e.target.value)}
                placeholder="例：2025"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-bold">ガッコム直接URL</label>
              <a
                href={buildGaccomSearchUrl(school.name, school.address, school.pref_code)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-blue-600 hover:underline"
              >
                ガッコムを検索して探す ↗
              </a>
            </div>
            <input
              type="url"
              value={gaccomUrl}
              onChange={(e) => setGaccomUrl(e.target.value)}
              placeholder="https://www.gaccom.jp/schools-12345/students.html"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">学校メモ</label>
            <textarea
              rows={3}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 font-bold">
              キャンセル
            </button>
            <button type="submit" disabled={saving || researching} className="rounded-lg bg-slate-900 px-4 py-2 font-bold text-white disabled:opacity-60">
              {saving ? '保存中...' : '保存する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
