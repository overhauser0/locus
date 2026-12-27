'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  buildGaccomSearchUrl,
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

/* ==================== Classroom Add/Edit Modal ==================== */
export function ClassroomModal({
  open,
  editing,
  preset,
  onSaved,
  onClose,
}: {
  open: boolean;
  editing: Classroom | null;
  preset?: { status?: ClassroomStatus; lat?: number; lng?: number } | null;
  onSaved: (cls: Classroom, isNew: boolean) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<ClassroomStatus>('教室');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [memo, setMemo] = useState('');
  const [geoMsg, setGeoMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setStatus(editing?.status || preset?.status || '教室');
    setAddress(editing?.address || '');
    setLat(editing ? String(editing.lat) : preset?.lat ? preset.lat.toFixed(5) : '');
    setLng(editing ? String(editing.lng) : preset?.lng ? preset.lng.toFixed(5) : '');
    setMemo(editing?.memo || '');
    setGeoMsg('');
  }, [open, editing, preset]);

  if (!open) return null;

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
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-extrabold text-slate-900">
            {editing ? '教室情報を編集' : '教室を登録'}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 p-5 text-xs">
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
              <option value="閉店">閉店（グレーピン）</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold">住所</label>
            <div className="flex gap-1.5">
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2"
              />
              <button
                type="button"
                onClick={handleGeocode}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-bold hover:bg-slate-100"
              >
                座標取得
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
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 font-bold">
              キャンセル
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 font-bold text-white">
              {saving ? '保存中...' : '保存する'}
            </button>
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
  const [geoMsg, setGeoMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setBrand(editing?.brand || '');
    setStyle(editing?.style || '個別');
    setStatus(editing?.status || 'active');
    setAddress(editing?.address || '');
    setWebsiteUrl(editing?.website_url || '');
    setLat(editing ? String(editing.lat) : '');
    setLng(editing ? String(editing.lng) : '');
    setMemo(editing?.memo || '');
    setGeoMsg('');
  }, [open, editing]);

  if (!open) return null;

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
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-extrabold text-slate-900">
            {editing ? '他塾情報を編集' : '他塾（競合）を登録'}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 p-5 text-xs">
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
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2"
              />
              <button
                type="button"
                onClick={handleGeocode}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-bold"
              >
                座標取得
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
  const [students, setStudents] = useState('');
  const [memo, setMemo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!school) return;
    setGaccomUrl(school.gaccom_url || '');
    setStudents(school.students_text || '');
    setMemo(school.memo || '');
  }, [school]);

  if (!school) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await locusApi.patchSchoolNote(school.id, {
        gaccom_url: gaccomUrl.trim() || null,
        students_text: students.trim() || null,
        memo: memo.trim(),
      });
      onSaved(res.school);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-extrabold text-slate-900">学校メモ・ガッコムURL登録</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 p-5 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="font-extrabold text-slate-900">{school.name}</div>
            <div className="text-[11px] text-slate-500">
              {SCHOOL_TYPE_META[school.school_type].label}（{OWNER_LABELS[school.owner_type]}）・
              {school.address}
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
              placeholder="https://www.gaccom.jp/schools-12345/"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">児童・生徒数（任意）</label>
            <input
              value={students}
              onChange={(e) => setStudents(e.target.value)}
              placeholder="例：620名"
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
            <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 font-bold text-white">
              {saving ? '保存中...' : '保存する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
