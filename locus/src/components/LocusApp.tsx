'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  CircleDot,
  Loader2,
  LocateFixed,
  LogOut,
  MapPin,
  Maximize2,
  Menu,
  Move,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatDistance,
  formatDistanceExact,
  formatSchoolStudents,
  getEffectiveStudentCount,
  getGaccomLink,
  haversineMeters,
  OWNER_LABELS,
  parseCsvText,
  PREF_META,
  SCHOOL_TYPE_META,
  type Classroom,
  type ClassroomStatus,
  type Competitor,
  type CompetitorStatus,
  type OwnerType,
  type School,
  type SchoolType,
} from '@locus/shared';
import { authApi, locusApi } from '@/lib/api';
import {
  loadStoredFilters,
  PREF_ORDER,
  saveStoredFilters,
} from '@/lib/filter-storage';
import { requestCurrentPosition, type UserLocation } from '@/lib/geolocation';
import {
  createRelocateTarget,
  hasRelocated,
  moveRelocateTarget,
  relocationDistanceMeters,
  resetRelocateTarget,
  type RelocatePinTarget,
} from '@/lib/relocate-pin';
import type { MapCanvasHandle } from './MapCanvas';
import CompareModal, { type TableModalTab } from './CompareModal';
import AiResearchModal from './AiResearchModal';
import { ClassroomModal, CompetitorModal, SchoolNoteModal } from './EntityModals';
import CustomSelect from './CustomSelect';

const MapCanvas = dynamic(() => import('./MapCanvas'), { ssr: false });

const CATCHMENT_RADIUS_OPTIONS = [500, 1000, 1500, 2000, 3000, 5000].map((r) => ({
  value: r,
  label: `半径 ${formatDistance(r)}`,
  description: r === 500 ? '徒歩約6分' : r === 1000 ? '徒歩約12分' : r === 1500 ? '徒歩約19分' : r === 2000 ? '自転車約10分' : r === 3000 ? '自転車約15分' : '広域エリア',
}));

export default function LocusApp({ onLogout }: { onLogout: () => void }) {
  const mapRef = useRef<MapCanvasHandle | null>(null);

  const [schools, setSchools] = useState<School[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [loading, setLoading] = useState(true);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<'filter' | 'classrooms' | 'competitors' | 'data'>('filter');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  // Filters
  const [filtersHydrated, setFiltersHydrated] = useState(false);
  const [visibleClsStatuses, setVisibleClsStatuses] = useState<Set<ClassroomStatus>>(
    () => new Set(['教室', '候補', '閉校']),
  );
  const [visibleCompStatuses, setVisibleCompStatuses] = useState<Set<CompetitorStatus>>(
    () => new Set(['active', 'ai_draft']),
  );
  const [visibleSchoolTypes, setVisibleSchoolTypes] = useState<Set<SchoolType>>(
    () => new Set(['es', 'js', 'hs', 'cs', 'ss']),
  );
  const [visibleOwners, setVisibleOwners] = useState<Set<OwnerType>>(
    () => new Set(['pub', 'prv', 'nat']),
  );
  const [visiblePrefs, setVisiblePrefs] = useState<Set<string>>(() => new Set(PREF_ORDER));

  // Map modes
  const [useClustering, setUseClustering] = useState(true);
  const [showCircles, setShowCircles] = useState(true);
  const [radiusMeters, setRadiusMeters] = useState(2000);
  const [circleTargets, setCircleTargets] = useState<Set<ClassroomStatus>>(
    () => new Set(['教室', '候補']),
  );
  const [simMode, setSimMode] = useState(false);
  const [simPoint, setSimPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [relocateTarget, setRelocateTarget] = useState<RelocatePinTarget | null>(null);
  const [relocateSaving, setRelocateSaving] = useState(false);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [viewportLimit, setViewportLimit] = useState({ limited: false, totalInView: 0 });

  // Analysis Drawer
  const [drawerTarget, setDrawerTarget] = useState<{
    title: string;
    sub: string;
    badge: string;
    lat: number;
    lng: number;
    isSim: boolean;
  } | null>(null);
  const [drawerSection, setDrawerSection] = useState<'schools' | 'competitors'>('schools');
  const [drawerSchoolFilter, setDrawerSchoolFilter] = useState<'all' | 'es' | 'js' | 'hs' | 'other'>('all');

  // Modals & Quick URL Bar
  const [tableModal, setTableModal] = useState<{ open: boolean; tab: TableModalTab }>({
    open: false,
    tab: 'comparison',
  });
  const [aiOpen, setAiOpen] = useState(false);
  const [clsModal, setClsModal] = useState<{
    open: boolean;
    editing: Classroom | null;
    preset?: { status?: ClassroomStatus; lat?: number; lng?: number } | null;
  }>({ open: false, editing: null });
  const [compModal, setCompModal] = useState<{ open: boolean; editing: Competitor | null }>({
    open: false,
    editing: null,
  });
  const [noteSchool, setNoteSchool] = useState<School | null>(null);
  const [researchingSchoolIds, setResearchingSchoolIds] = useState<Set<string>>(() => new Set());
  const [quickUrlSchool, setQuickUrlSchool] = useState<School | null>(null);
  const [quickUrlValue, setQuickUrlValue] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // Restore saved filter selections from localStorage on client mount
  useEffect(() => {
    if (window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    const saved = loadStoredFilters();
    if (saved) {
      setVisibleClsStatuses(new Set(saved.visibleClsStatuses));
      setVisibleCompStatuses(new Set(saved.visibleCompStatuses));
      setVisibleSchoolTypes(new Set(saved.visibleSchoolTypes));
      setVisibleOwners(new Set(saved.visibleOwners));
      setVisiblePrefs(new Set(saved.visiblePrefs));
      setUseClustering(saved.useClustering);
      setShowCircles(saved.showCircles);
      setRadiusMeters(saved.radiusMeters);
      setCircleTargets(new Set(saved.circleTargets));
    }
    setFiltersHydrated(true);
  }, []);

  const closeSidebarOnMobile = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  }, []);

  // Persist filter selections whenever they change after hydration
  useEffect(() => {
    if (!filtersHydrated) return;
    saveStoredFilters({
      visibleClsStatuses: Array.from(visibleClsStatuses),
      visibleCompStatuses: Array.from(visibleCompStatuses),
      visibleSchoolTypes: Array.from(visibleSchoolTypes),
      visibleOwners: Array.from(visibleOwners),
      visiblePrefs: Array.from(visiblePrefs),
      useClustering,
      showCircles,
      radiusMeters,
      circleTargets: Array.from(circleTargets),
    });
  }, [
    filtersHydrated,
    visibleClsStatuses,
    visibleCompStatuses,
    visibleSchoolTypes,
    visibleOwners,
    visiblePrefs,
    useClustering,
    showCircles,
    radiusMeters,
    circleTargets,
  ]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2600);
  }, []);

  const handleDeleteClassroom = useCallback(
    async (cls: Classroom) => {
      try {
        await locusApi.deleteClassroom(cls.id);
        setClassrooms((prev) => prev.filter((c) => c.id !== cls.id));
        showToast(`「${cls.name}」を削除しました`);
      } catch (err) {
        showToast(`削除エラー: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [showToast],
  );

  const handleDeleteCompetitor = useCallback(
    async (comp: Competitor) => {
      try {
        await locusApi.deleteCompetitor(comp.id);
        setCompetitors((prev) => prev.filter((c) => c.id !== comp.id));
        showToast(`「${comp.name}」を削除しました`);
      } catch (err) {
        showToast(`削除エラー: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [showToast],
  );

  const handleLocateMe = useCallback(async () => {
    if (locating) return;
    setLocating(true);
    try {
      const loc = await requestCurrentPosition();
      setUserLocation(loc);
      mapRef.current?.flyTo(loc.lat, loc.lng, 15);
      const accuracyText = Number.isFinite(loc.accuracy)
        ? `（誤差 約${Math.round(loc.accuracy)}m）`
        : '';
      showToast(`現在地へ移動しました${accuracyText}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '現在地の取得に失敗しました');
    } finally {
      setLocating(false);
    }
  }, [locating, showToast]);

  const loadAllData = useCallback(async () => {
    const [schRes, clsRes, compRes] = await Promise.all([
      locusApi.getSchools(),
      locusApi.getClassrooms(),
      locusApi.getCompetitors(),
    ]);
    setSchools(schRes.schools);
    setClassrooms(clsRes.classrooms);
    setCompetitors(compRes.competitors);
  }, []);

  useEffect(() => {
    loadAllData()
      .then(() => setTimeout(() => mapRef.current?.fitClassrooms(), 300))
      .catch((err) => showToast(err instanceof Error ? err.message : 'データ読込エラー'))
      .finally(() => setLoading(false));
  }, [loadAllData, showToast]);

  // Derived filtered schools
  const filteredSchools = useMemo(() => {
    return schools.filter(
      (s) =>
        visiblePrefs.has(s.pref_code) &&
        visibleOwners.has(s.owner_type) &&
        visibleSchoolTypes.has(s.school_type),
    );
  }, [schools, visiblePrefs, visibleOwners, visibleSchoolTypes]);

  const draftCompetitors = useMemo(
    () => competitors.filter((c) => c.status === 'ai_draft'),
    [competitors],
  );

  // Catchment items for right drawer
  const drawerItems = useMemo(() => {
    if (!drawerTarget) return { schools: [], competitors: [] };
    const { lat, lng } = drawerTarget;
    const degLat = radiusMeters / 111000 + 0.01;
    const degLng = radiusMeters / (111000 * Math.cos((lat * Math.PI) / 180)) + 0.01;

    const schList: Array<{ school: School; dist: number }> = [];
    for (const s of schools) {
      if (!visibleOwners.has(s.owner_type)) continue;
      if (Math.abs(s.lat - lat) > degLat || Math.abs(s.lng - lng) > degLng) continue;
      const dist = haversineMeters(lat, lng, s.lat, s.lng);
      if (dist <= radiusMeters) schList.push({ school: s, dist });
    }
    schList.sort((a, b) => a.dist - b.dist);

    const compList: Array<{ comp: Competitor; dist: number }> = [];
    for (const c of competitors) {
      if (c.status !== 'active' && c.status !== 'ai_draft') continue;
      if (Math.abs(c.lat - lat) > degLat || Math.abs(c.lng - lng) > degLng) continue;
      const dist = haversineMeters(lat, lng, c.lat, c.lng);
      if (dist <= radiusMeters) compList.push({ comp: c, dist });
    }
    compList.sort((a, b) => a.dist - b.dist);

    return { schools: schList, competitors: compList };
  }, [drawerTarget, schools, competitors, radiusMeters, visibleOwners]);

  // Search suggestions
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { cls: [] as Classroom[], comps: [] as Competitor[], sch: [] as School[] };
    return {
      cls: classrooms
        .filter((c) => c.name.toLowerCase().includes(q) || c.address.toLowerCase().includes(q))
        .slice(0, 5),
      comps: competitors
        .filter((c) => c.name.toLowerCase().includes(q) || c.brand.toLowerCase().includes(q))
        .slice(0, 5),
      sch: schools
        .filter((s) => s.name.toLowerCase().includes(q) || s.address.toLowerCase().includes(q))
        .slice(0, 12),
    };
  }, [searchQuery, classrooms, competitors, schools]);

  const prefSummaryLabel = useMemo(() => {
    const total = PREF_ORDER.length;
    const n = visiblePrefs.size;
    if (n === total) return `全${total}県`;
    if (n === 0) return '未選択';
    return `${n} / ${total}県`;
  }, [visiblePrefs]);

  const handleCsvUpload = async (file: File) => {
    setImportStatus('CSVを読み込み中...');
    try {
      const buf = await file.arrayBuffer();
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch {
        text = new TextDecoder('shift-jis').decode(buf);
      }
      const rows = parseCsvText(text);
      if (rows.length < 2) throw new Error('データ行がありません');
      const headers = rows[0].map((h) => h.trim().toLowerCase());
      const findCol = (pats: string[]) => headers.findIndex((h) => pats.some((p) => h.includes(p)));
      const iName = findCol(['教室名', '名称', '名前', 'name']);
      const iStatus = findCol(['区分', 'ステータス', 'status']);
      const iAddr = findCol(['住所', '所在地', 'address']);
      const iMemo = findCol(['メモ', '備考', 'memo']);
      const iLat = findCol(['緯度', 'lat']);
      const iLng = findCol(['経度', 'lng', 'lon']);
      if (iName === -1) throw new Error('「教室名」列が見つかりません');

      const items = rows.slice(1).map((r) => {
        const lat = iLat >= 0 ? parseFloat((r[iLat] || '').trim()) : NaN;
        const lng = iLng >= 0 ? parseFloat((r[iLng] || '').trim()) : NaN;
        return {
          name: (r[iName] || '').trim(),
          status: iStatus >= 0 ? r[iStatus] : '教室',
          address: iAddr >= 0 ? r[iAddr] : '',
          memo: iMemo >= 0 ? r[iMemo] : '',
          lat: Number.isFinite(lat) ? lat : undefined,
          lng: Number.isFinite(lng) ? lng : undefined,
        };
      }).filter((x) => x.name);

      setImportStatus(`サーバーで座標変換・DB保存中（${items.length}件）...`);
      const res = await locusApi.importClassrooms(importMode, items);
      setClassrooms(res.classrooms);
      setImportStatus(
        `${res.importedCount}件を取り込みました${res.failed.length ? `（失敗 ${res.failed.length}件）` : ''}`,
      );
      showToast(`${res.importedCount}件の教室をDBへ取り込みました`);
    } catch (err) {
      setImportStatus(`エラー: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSaveQuickUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUrlSchool || !quickUrlValue.trim()) return;
    const res = await locusApi.patchSchoolNote(quickUrlSchool.id, {
      gaccom_url: quickUrlValue.trim(),
    });
    setSchools((prev) => prev.map((s) => (s.id === res.school.id ? res.school : s)));
    setQuickUrlSchool(null);
    setQuickUrlValue('');
    showToast(`「${res.school.name}」のガッコムURLをDBへ保存しました`);
  };

  const handleResearchSchoolStudents = useCallback(
    async (schoolId: string) => {
      let alreadyRunning = false;
      setResearchingSchoolIds((prev) => {
        if (prev.has(schoolId)) {
          alreadyRunning = true;
          return prev;
        }
        const next = new Set(prev);
        next.add(schoolId);
        return next;
      });
      if (alreadyRunning) return;

      try {
        const res = await locusApi.researchSchoolStudents(schoolId);
        setSchools((prev) => prev.map((s) => (s.id === res.school.id ? res.school : s)));
        if (res.found) {
          const label = formatSchoolStudents(res.school);
          showToast(`「${res.school.name}」の生徒数 ${label || ''} を取得しました`);
        } else {
          showToast(res.message || `「${res.school.name}」の生徒数を特定できませんでした`);
        }
      } catch (err) {
        showToast(
          `生徒数取得エラー: ${err instanceof Error ? err.message : String(err)}`,
        );
      } finally {
        setResearchingSchoolIds((prev) => {
          const next = new Set(prev);
          next.delete(schoolId);
          return next;
        });
      }
    },
    [showToast],
  );

  const toggleSet = <T,>(setter: React.Dispatch<React.SetStateAction<Set<T>>>, value: T) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  useEffect(() => {
    if (!relocateTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !relocateSaving) {
        setRelocateTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [relocateTarget, relocateSaving]);

  const handleStartRelocateClassroom = useCallback(
    (id: string) => {
      const c = classrooms.find((x) => x.id === id);
      if (!c) return;
      setSimMode(false);
      setQuickUrlSchool(null);
      closeSidebarOnMobile();
      setRelocateTarget(
        createRelocateTarget({
          kind: 'classroom',
          id: c.id,
          name: c.name,
          lat: c.lat,
          lng: c.lng,
        }),
      );
      mapRef.current?.zoomForRelocate(c.lat, c.lng);
    },
    [classrooms, closeSidebarOnMobile],
  );

  const handleStartRelocateCompetitor = useCallback(
    (id: string) => {
      const comp = competitors.find((x) => x.id === id);
      if (!comp) return;
      setSimMode(false);
      setQuickUrlSchool(null);
      closeSidebarOnMobile();
      setRelocateTarget(
        createRelocateTarget({
          kind: 'competitor',
          id: comp.id,
          name: comp.name,
          lat: comp.lat,
          lng: comp.lng,
        }),
      );
      mapRef.current?.zoomForRelocate(comp.lat, comp.lng);
    },
    [competitors, closeSidebarOnMobile],
  );

  const handleRelocateMove = useCallback((lat: number, lng: number) => {
    setRelocateTarget((prev) => (prev ? moveRelocateTarget(prev, lat, lng) : null));
  }, []);

  const handleSaveRelocate = useCallback(async () => {
    if (!relocateTarget || !hasRelocated(relocateTarget) || relocateSaving) return;
    setRelocateSaving(true);
    try {
      if (relocateTarget.kind === 'classroom') {
        const res = await locusApi.updateClassroom(relocateTarget.id, {
          lat: relocateTarget.lat,
          lng: relocateTarget.lng,
        });
        setClassrooms((prev) =>
          prev.map((c) => (c.id === res.classroom.id ? res.classroom : c)),
        );
        setDrawerTarget((prev) =>
          prev && !prev.isSim && prev.title === res.classroom.name
            ? { ...prev, lat: res.classroom.lat, lng: res.classroom.lng }
            : prev,
        );
      } else {
        const res = await locusApi.updateCompetitor(relocateTarget.id, {
          lat: relocateTarget.lat,
          lng: relocateTarget.lng,
        });
        setCompetitors((prev) =>
          prev.map((c) => (c.id === res.competitor.id ? res.competitor : c)),
        );
      }
      const savedName = relocateTarget.name;
      setRelocateTarget(null);
      showToast(`「${savedName}」の位置を保存しました`);
    } catch (err) {
      showToast(
        `位置の保存に失敗しました: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setRelocateSaving(false);
    }
  }, [relocateTarget, relocateSaving, showToast]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-100">
      <MapCanvas
        ref={mapRef}
        schools={schools}
        filteredSchools={filteredSchools}
        classrooms={classrooms}
        competitors={competitors}
        visibleClsStatuses={visibleClsStatuses}
        visibleCompStatuses={visibleCompStatuses}
        visibleOwners={visibleOwners}
        useClustering={useClustering}
        showCircles={showCircles}
        radiusMeters={radiusMeters}
        circleTargets={circleTargets}
        simMode={simMode}
        simPoint={simPoint}
        relocateTarget={relocateTarget}
        userLocation={userLocation}
        researchingSchoolIds={researchingSchoolIds}
        onMapClickForSim={(lat, lng) => {
          setSimPoint({ lat, lng });
          setDrawerTarget({
            title: '候補地点（仮置き）',
            sub: `${lat.toFixed(5)}, ${lng.toFixed(5)} ／ 半径 ${formatDistance(radiusMeters)}`,
            badge: '仮置き',
            lat,
            lng,
            isSim: true,
          });
        }}
        onStartRelocateClassroom={handleStartRelocateClassroom}
        onStartRelocateCompetitor={handleStartRelocateCompetitor}
        onRelocateMove={handleRelocateMove}
        onViewportLimitChange={setViewportLimit}
        onEditClassroom={(id) => {
          const found = classrooms.find((c) => c.id === id) || null;
          setClsModal({ open: true, editing: found });
        }}
        onAnalyzeClassroom={(id) => {
          const c = classrooms.find((x) => x.id === id);
          if (!c) return;
          setDrawerTarget({
            title: c.name,
            sub: `${c.address || ''} ／ 半径 ${formatDistance(radiusMeters)}`,
            badge: c.status,
            lat: c.lat,
            lng: c.lng,
            isSim: false,
          });
        }}
        onEditSchoolNote={(id) => {
          const s = schools.find((x) => x.id === id) || null;
          setNoteSchool(s);
        }}
        onResearchSchoolStudents={handleResearchSchoolStudents}
        onGaccomSearchClick={(id) => {
          const s = schools.find((x) => x.id === id) || null;
          if (s) {
            setQuickUrlSchool(s);
            setQuickUrlValue('');
          }
        }}
        onEditCompetitor={(id) => {
          const found = competitors.find((c) => c.id === id) || null;
          setCompModal({ open: true, editing: found });
        }}
        onApproveCompetitor={async (id) => {
          await locusApi.approveCompetitor(id);
          await loadAllData();
          showToast('他塾を確定登録しました');
        }}
        onRejectCompetitor={async (id) => {
          await locusApi.rejectCompetitor(id);
          await loadAllData();
          showToast('AI候補を却下しました');
        }}
        onAnalyzeUserLocation={(lat, lng) => {
          setDrawerTarget({
            title: '現在地',
            sub: `${lat.toFixed(5)}, ${lng.toFixed(5)} ／ 半径 ${formatDistance(radiusMeters)}`,
            badge: '現在地',
            lat,
            lng,
            isSim: false,
          });
        }}
        onRegisterCandidateAtLocation={(lat, lng) => {
          setClsModal({
            open: true,
            editing: null,
            preset: { status: '候補', lat, lng },
          });
        }}
        onClearUserLocation={() => {
          setUserLocation(null);
          showToast('現在地ピンを消去しました');
        }}
      />

      {/* Top Floating Quickbar (single-row horizontal scroll on compact viewports) */}
      <div
        className={`pointer-events-none absolute top-3 right-3 z-[820] flex items-center gap-1.5 transition-all sm:top-3.5 sm:right-3.5 sm:gap-2 ${
          sidebarOpen ? 'left-3 md:left-[372px]' : 'left-3 sm:left-3.5'
        }`}
      >
        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/80 bg-white/95 px-3 py-2 text-xs font-bold text-slate-900 shadow-lg backdrop-blur-md hover:bg-white sm:px-3.5"
          >
            <Menu className="h-4 w-4" />
            メニュー
          </button>
        )}

        <div className="no-scrollbar pointer-events-auto flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto py-0.5 pr-1 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setSimMode((v) => {
                const next = !v;
                if (next) setRelocateTarget(null);
                return next;
              });
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-bold shadow-lg backdrop-blur-md transition sm:px-3.5 ${
              simMode
                ? 'border-green-700 bg-green-600 text-white'
                : 'border-white/80 bg-white/90 text-slate-800 hover:bg-white'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            候補を仮置き
          </button>

          <button
            type="button"
            onClick={() => setUseClustering((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-bold shadow-lg backdrop-blur-md transition sm:px-3.5 ${
              useClustering
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-white/80 bg-white/90 text-slate-800 hover:bg-white'
            }`}
          >
            <Share2 className="h-3.5 w-3.5" />
            ピンまとめ：{useClustering ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => setShowCircles((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-bold shadow-lg backdrop-blur-md transition sm:px-3.5 ${
              showCircles
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-white/80 bg-white/90 text-slate-800 hover:bg-white'
            }`}
          >
            <CircleDot className="h-3.5 w-3.5" />
            商圏円 {formatDistance(radiusMeters)}
          </button>

          <button
            type="button"
            onClick={() => mapRef.current?.fitClassrooms()}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/80 bg-white/90 px-3 py-2 text-xs font-bold text-slate-800 shadow-lg backdrop-blur-md hover:bg-white sm:px-3.5"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            全教室表示
          </button>

          <button
            type="button"
            onClick={() => setTableModal({ open: true, tab: 'comparison' })}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/80 bg-white/90 px-3 py-2 text-xs font-bold text-slate-800 shadow-lg backdrop-blur-md hover:bg-white sm:px-3.5"
          >
            <Table2 className="h-3.5 w-3.5" />
            商圏比較
          </button>

          <button
            type="button"
            onClick={() => setAiOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-purple-700 bg-purple-700 px-3 py-2 text-xs font-extrabold text-white shadow-lg transition hover:bg-purple-800 sm:px-3.5"
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI他塾調査
            {draftCompetitors.length > 0 && (
              <span className="rounded-full bg-orange-400 px-1.5 py-0.2 text-[10px] font-black text-slate-950">
                {draftCompetitors.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Bottom-Right Geolocation Icon Button (stacked cleanly above Leaflet zoom controls) */}
      <button
        type="button"
        onClick={handleLocateMe}
        disabled={locating}
        aria-label="現在地を取得"
        title="現在地を取得して地図を移動"
        className={`absolute right-[calc(10px+env(safe-area-inset-right,0px))] bottom-[calc(122px+env(safe-area-inset-bottom,0px))] z-[830] flex h-9 w-9 items-center justify-center rounded-xl border shadow-lg backdrop-blur-md transition disabled:opacity-70 ${
          userLocation
            ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
            : 'border-white/80 bg-white/95 text-slate-800 hover:bg-white'
        }`}
      >
        {locating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <LocateFixed className="h-4 w-4" />
        )}
      </button>

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="absolute inset-0 z-[890] bg-slate-900/20 backdrop-blur-[1px] md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Floating Glass Panel */}
      <aside
        className={`absolute top-3 bottom-[calc(12px+env(safe-area-inset-bottom,0px))] left-3 z-[900] flex w-[min(346px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-white/75 bg-white/92 shadow-2xl backdrop-blur-xl transition-transform duration-200 sm:top-3.5 sm:bottom-[calc(14px+env(safe-area-inset-bottom,0px))] sm:left-3.5 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-[calc(100%+24px)]'
        }`}
      >
        <div className="border-b border-slate-200/80 p-3.5 pb-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-yellow-400 to-amber-500 text-white shadow-md shadow-amber-500/30">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-[15px] font-extrabold tracking-tight text-slate-900">Locus</h1>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={async () => {
                  await authApi.logout();
                  onLogout();
                }}
                title="ログアウト"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white/70 text-slate-500 hover:bg-white hover:text-slate-900"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                title="パネルを閉じる"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white/70 text-slate-500 hover:bg-white hover:text-slate-900"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Global Search */}
          <div className="relative mt-2.5">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="教室・他塾・学校名・地名で検索..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/90 py-2 pl-8 pr-7 text-xs outline-none focus:border-blue-600 focus:bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {searchOpen && searchQuery.trim() && (
              <div className="absolute top-full right-0 left-0 z-50 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                {searchMatches.cls.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      closeSidebarOnMobile();
                      mapRef.current?.focusClassroom(c.id);
                    }}
                    className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-blue-50"
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        c.status === '教室'
                          ? 'bg-yellow-500'
                          : c.status === '候補'
                            ? 'bg-green-600'
                            : 'bg-slate-500'
                      }`}
                    />
                    <span className="truncate font-bold">{c.name}</span>
                  </button>
                ))}
                {searchMatches.comps.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      closeSidebarOnMobile();
                      mapRef.current?.focusCompetitor(c.id);
                    }}
                    className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-purple-50"
                  >
                    <span className="h-2.5 w-2.5 rotate-45 bg-purple-600" />
                    <span className="truncate font-bold">{c.name}</span>
                  </button>
                ))}
                {searchMatches.sch.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      closeSidebarOnMobile();
                      mapRef.current?.focusSchool(s.id);
                    }}
                    className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-blue-50"
                  >
                    <span className="font-extrabold text-blue-600">
                      {SCHOOL_TYPE_META[s.school_type].short}
                    </span>
                    <span className="truncate font-semibold">{s.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={async () => {
                    setSearchOpen(false);
                    closeSidebarOnMobile();
                    try {
                      const geo = await locusApi.geocode(searchQuery);
                      if (geo.found && geo.lat !== undefined && geo.lng !== undefined) {
                        mapRef.current?.flyTo(geo.lat, geo.lng, 14);
                        showToast(`「${geo.title || searchQuery}」へ移動しました`);
                      } else {
                        showToast('該当する地名が見つかりませんでした');
                      }
                    } catch {
                      showToast('地名検索に失敗しました');
                    }
                  }}
                  className="w-full bg-slate-50 px-3 py-2 text-left text-xs font-bold text-blue-600 hover:bg-blue-50"
                >
                  「{searchQuery}」を地名で地図移動 →
                </button>
              </div>
            )}
          </div>

          {/* Tabs */}
          <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-xl bg-slate-900/5 p-1 text-[11.5px] font-bold">
            {(
              [
                ['filter', 'フィルタ'],
                ['classrooms', '教室'],
                ['competitors', '他塾'],
                ['data', 'データ'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`rounded-lg py-1.5 transition ${
                  activeTab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Body */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
          {loading ? (
            <div className="py-10 text-center text-slate-400">PostgreSQL からデータ取得中...</div>
          ) : activeTab === 'filter' ? (
            <>
              {/* Classrooms */}
              <section className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-extrabold text-slate-900">当社教室</h2>
                  <button
                    type="button"
                    onClick={() => mapRef.current?.fitClassrooms()}
                    className="text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    範囲を合わせる
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['教室', 'bg-yellow-500', 'border-amber-400 bg-amber-50/70 text-slate-900'],
                      ['候補', 'bg-green-600', 'border-green-500 bg-green-50/70 text-slate-900'],
                      ['閉校', 'bg-slate-500', 'border-slate-500 bg-slate-100 text-slate-900'],
                    ] as const
                  ).map(([st, dot, activeClass]) => {
                    const active = visibleClsStatuses.has(st);
                    const count = classrooms.filter((c) => c.status === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleSet(setVisibleClsStatuses, st)}
                        className={`flex items-center justify-between gap-1 rounded-xl border-[1.5px] px-2.5 py-2 text-left transition ${
                          active
                            ? `${activeClass} font-bold shadow-2xs`
                            : 'border-transparent bg-slate-100/70 font-semibold text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full transition ${dot} ${
                              active ? 'opacity-100' : 'opacity-35'
                            }`}
                          />
                          <span className="truncate text-[11.5px]">{st}</span>
                        </span>
                        <span
                          className={`shrink-0 text-[10.5px] font-extrabold tabular-nums ${
                            active ? 'text-slate-600' : 'text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Competitors */}
              <section className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-extrabold text-slate-900">他塾（競合）</h2>
                  <button
                    type="button"
                    onClick={() => setAiOpen(true)}
                    className="text-[11px] font-bold text-purple-700 hover:underline"
                  >
                    AIで調査
                  </button>
                </div>
                <div className="space-y-1.5">
                  {(
                    [
                      [
                        'active',
                        '他塾',
                        'bg-purple-600',
                        'border-purple-500 bg-purple-50/60 text-slate-900',
                      ],
                      [
                        'ai_draft',
                        'AI検出',
                        'bg-orange-500',
                        'border-orange-400 bg-orange-50/60 text-slate-900',
                      ],
                      [
                        'closed',
                        '閉校',
                        'bg-slate-400',
                        'border-slate-400 bg-slate-100/90 text-slate-900',
                      ],
                    ] as const
                  ).map(([st, label, dot, activeClass]) => {
                    const active = visibleCompStatuses.has(st);
                    const count = competitors.filter((c) => c.status === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleSet<CompetitorStatus>(setVisibleCompStatuses, st)}
                        className={`flex w-full items-center gap-2 rounded-xl border-[1.5px] px-2.5 py-1.5 text-left transition ${
                          active
                            ? `${activeClass} font-bold shadow-2xs`
                            : 'border-transparent bg-slate-100/65 font-semibold text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rotate-45 transition ${dot} ${
                            active ? 'opacity-100' : 'opacity-35'
                          }`}
                        />
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums ${
                            active ? 'bg-white/80 text-slate-600' : 'bg-slate-200/60 text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Catchment Radius */}
              <section className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-extrabold text-slate-900">商圏円</h2>
                  <button
                    type="button"
                    aria-pressed={showCircles}
                    onClick={() => setShowCircles((v) => !v)}
                    className={`rounded-lg border-[1.5px] px-2.5 py-1 text-[11px] font-bold transition ${
                      showCircles
                        ? 'border-slate-900 bg-white text-slate-900 shadow-2xs'
                        : 'border-transparent bg-slate-100 text-slate-400 hover:bg-slate-200/70'
                    }`}
                  >
                    {showCircles ? '表示中' : '非表示'}
                  </button>
                </div>
                <CustomSelect
                  value={radiusMeters}
                  options={CATCHMENT_RADIUS_OPTIONS}
                  onChange={setRadiusMeters}
                  ariaLabel="商圏円の半径"
                  icon={<CircleDot className="h-3.5 w-3.5" />}
                />
                <div className="mt-2.5 flex items-center gap-1.5 border-t border-dashed border-slate-200 pt-2 text-[11px]">
                  <span className="shrink-0 font-semibold text-slate-500">対象:</span>
                  <div className="grid flex-1 grid-cols-3 gap-1.5">
                    {(['教室', '候補', '閉校'] as const).map((st) => {
                      const active = circleTargets.has(st);
                      return (
                        <button
                          key={st}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleSet(setCircleTargets, st)}
                          className={`rounded-lg border-[1.5px] py-1 text-center text-[11px] transition ${
                            active
                              ? 'border-slate-800 bg-white font-bold text-slate-900 shadow-2xs'
                              : 'border-transparent bg-slate-100/80 font-semibold text-slate-400 hover:bg-slate-100'
                          }`}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Schools */}
              <section className="rounded-xl border border-slate-200/80 bg-white/80 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-extrabold text-slate-900">小中高ピン</h2>
                  <button
                    type="button"
                    aria-pressed={useClustering}
                    onClick={() => setUseClustering((v) => !v)}
                    className={`rounded-lg border-[1.5px] px-2.5 py-1 text-[11px] font-bold transition ${
                      useClustering
                        ? 'border-slate-900 bg-white text-slate-900 shadow-2xs'
                        : 'border-transparent bg-slate-100 text-slate-400 hover:bg-slate-200/70'
                    }`}
                  >
                    ピンまとめ
                  </button>
                </div>
                <div className="space-y-1.5">
                  {(['es', 'js', 'hs', 'cs', 'ss'] as const).map((tp) => {
                    const active = visibleSchoolTypes.has(tp);
                    const meta = SCHOOL_TYPE_META[tp];
                    const count = schools.filter(
                      (s) =>
                        s.school_type === tp &&
                        visiblePrefs.has(s.pref_code) &&
                        visibleOwners.has(s.owner_type),
                    ).length;
                    return (
                      <button
                        key={tp}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleSet(setVisibleSchoolTypes, tp)}
                        style={active ? { borderColor: meta.color } : undefined}
                        className={`flex w-full items-center gap-2 rounded-xl border-[1.5px] px-2.5 py-1.5 text-left transition ${
                          active
                            ? 'bg-white font-bold text-slate-900 shadow-2xs'
                            : 'border-transparent bg-slate-100/65 font-semibold text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 bg-white text-[10px] font-extrabold transition ${
                            active ? 'opacity-100' : 'opacity-40'
                          }`}
                          style={{
                            borderColor: meta.color,
                            color: meta.color,
                          }}
                        >
                          {meta.short}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{meta.label}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums ${
                            active ? 'bg-slate-100 text-slate-600' : 'bg-slate-200/60 text-slate-400'
                          }`}
                        >
                          {count.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-dashed border-slate-200 pt-2">
                  {(['pub', 'prv', 'nat'] as const).map((ow) => {
                    const active = visibleOwners.has(ow);
                    return (
                      <button
                        key={ow}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleSet(setVisibleOwners, ow)}
                        className={`rounded-lg border-[1.5px] py-1.5 text-center text-[11px] transition ${
                          active
                            ? 'border-slate-800 bg-white font-bold text-slate-900 shadow-2xs'
                            : 'border-transparent bg-slate-100/80 font-semibold text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        {OWNER_LABELS[ow]}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Prefecture Accordion */}
              <details className="group rounded-xl border border-slate-200/80 bg-white/80">
                <summary className="flex cursor-pointer list-none items-center justify-between p-3 font-extrabold text-slate-900">
                  <span className="flex items-center gap-2">
                    対象エリア
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">
                      {prefSummaryLabel}
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
                </summary>
                <div className="border-t border-slate-200/80 p-3 pt-2">
                  <div className="mb-2 flex flex-wrap gap-2 text-[11px] font-bold text-blue-600">
                    <button type="button" onClick={() => setVisiblePrefs(new Set(PREF_ORDER))}>
                      全選択
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisiblePrefs(new Set(['40', '41', '42', '43', '44', '45', '46']))}
                    >
                      九州
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisiblePrefs(new Set(['31', '32', '33', '34', '35']))}
                    >
                      中国
                    </button>
                    <button type="button" onClick={() => setVisiblePrefs(new Set(['37']))}>
                      香川
                    </button>
                    <button type="button" onClick={() => setVisiblePrefs(new Set())}>
                      解除
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PREF_ORDER.map((code) => {
                      const active = visiblePrefs.has(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleSet(setVisiblePrefs, code)}
                          className={`rounded-lg border-[1.5px] px-2 py-1.5 text-center text-[11px] transition ${
                            active
                              ? 'border-slate-800 bg-white font-bold text-slate-900 shadow-2xs'
                              : 'border-transparent bg-slate-100/80 font-medium text-slate-400 hover:bg-slate-100'
                          }`}
                        >
                          {PREF_META[code].name.replace('県', '')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </details>
            </>
          ) : activeTab === 'classrooms' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-bold text-slate-500">{classrooms.length}件登録済み</span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTableModal({ open: true, tab: 'classrooms' })}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    一覧
                  </button>
                  <button
                    type="button"
                    onClick={() => setClsModal({ open: true, editing: null })}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    教室を追加
                  </button>
                </div>
              </div>
              {classrooms.map((c) => (
                <div
                  key={c.id}
                  onClick={() => {
                    closeSidebarOnMobile();
                    mapRef.current?.focusClassroom(c.id);
                  }}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2.5 hover:border-slate-400"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          c.status === '教室'
                            ? 'bg-yellow-500'
                            : c.status === '候補'
                              ? 'bg-green-600'
                              : 'bg-slate-500'
                        }`}
                      />
                      <span className="min-w-0 truncate font-extrabold text-slate-900">{c.name}</span>
                      {c.status !== '教室' && (
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9.5px] font-bold text-white ${
                            c.status === '候補' ? 'bg-green-600' : 'bg-slate-500'
                          }`}
                        >
                          {c.status}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setClsModal({ open: true, editing: c });
                      }}
                      className="shrink-0 whitespace-nowrap rounded border border-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-600"
                    >
                      編集
                    </button>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-slate-500">{c.address}</div>
                </div>
              ))}
            </div>
          ) : activeTab === 'competitors' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => setAiOpen(true)}
                  className="inline-flex min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-purple-700 px-2 py-1.5 text-[11px] font-extrabold text-white"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  AI調査
                </button>
                <button
                  type="button"
                  onClick={() => setTableModal({ open: true, tab: 'competitors' })}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Table2 className="h-3.5 w-3.5" />
                  一覧
                </button>
                <button
                  type="button"
                  onClick={() => setCompModal({ open: true, editing: null })}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  手動追加
                </button>
              </div>
              {competitors.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-400">
                  まだ他塾が登録されていません。「AIで他塾調査」または「手動追加」から登録できます。
                </div>
              ) : (
                competitors.map((comp) => (
                  <div
                    key={comp.id}
                    onClick={() => {
                      closeSidebarOnMobile();
                      mapRef.current?.focusCompetitor(comp.id);
                    }}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2.5 hover:border-purple-400"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9.5px] font-extrabold text-white ${
                            comp.status === 'ai_draft'
                              ? 'bg-orange-500'
                              : comp.status === 'active'
                                ? 'bg-purple-600'
                                : 'bg-slate-400'
                          }`}
                        >
                          {comp.status === 'ai_draft' ? 'AI' : comp.style}
                        </span>
                        <span className="min-w-0 truncate font-extrabold text-slate-900">{comp.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompModal({ open: true, editing: comp });
                        }}
                        className="shrink-0 whitespace-nowrap rounded border border-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-600"
                      >
                        編集
                      </button>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-slate-500">{comp.address}</div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Data Summary KPI */}
              <section className="rounded-xl border border-slate-200 bg-white p-3">
                <h2 className="mb-2 font-extrabold text-slate-900">登録データ集計</h2>
                <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200/80 bg-slate-50 py-2 text-center">
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">教室</div>
                    <div className="text-sm font-extrabold text-slate-900">{classrooms.length}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">他塾</div>
                    <div className="text-sm font-extrabold text-purple-700">{competitors.length}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">表示学校</div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {filteredSchools.length.toLocaleString()}
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-3">
                <h2 className="font-extrabold text-slate-900">教室CSV一括インポート（DB保存）</h2>
                <p className="mt-1 text-[11px] text-slate-500">
                  Excel編集のCSVをアップロードすると、サーバー側で座標変換してPostgreSQLへ保存し全員に即共有されます。
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
                  {(
                    [
                      ['replace', '置き換え'],
                      ['append', '追加'],
                    ] as const
                  ).map(([mode, label]) => {
                    const active = importMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setImportMode(mode)}
                        className={`rounded-lg border-[1.5px] py-1.5 text-center transition ${
                          active
                            ? 'border-slate-800 bg-white font-bold text-slate-900 shadow-2xs'
                            : 'border-transparent bg-slate-100/80 font-semibold text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <label className="mt-2.5 flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 hover:border-blue-500">
                  <Upload className="h-5 w-5 text-slate-400" />
                  <span className="mt-1 font-bold text-slate-700">CSVファイルを選択</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCsvUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {importStatus && (
                  <div className="mt-2 rounded-lg bg-blue-50 px-2.5 py-2 text-[11px] font-bold text-blue-800">
                    {importStatus}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </aside>

      {/* Viewport Limit Hint */}
      {viewportLimit.limited && !useClustering && (
        <div className="absolute bottom-[calc(14px+env(safe-area-inset-bottom,0px))] left-1/2 z-[845] flex max-w-[calc(100vw-88px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl bg-slate-900/90 px-3.5 py-2 text-[11px] font-semibold text-white shadow-xl backdrop-blur-md sm:bottom-[calc(20px+env(safe-area-inset-bottom,0px))] sm:rounded-full sm:text-xs">
          <span>
            広域のため中央800校（範囲内 {viewportLimit.totalInView.toLocaleString()}校中）を表示中
          </span>
          <button
            type="button"
            onClick={() => setUseClustering(true)}
            className="shrink-0 rounded-full border border-white/30 bg-white/15 px-2.5 py-0.5 text-[11px] font-bold"
          >
            ピンまとめON
          </button>
        </div>
      )}

      {/* Right Catchment Analysis Drawer (bottom sheet on mobile, right panel on md+) */}
      {drawerTarget && (
        <aside className="absolute inset-x-2.5 bottom-[calc(10px+env(safe-area-inset-bottom,0px))] z-[860] flex max-h-[58%] flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/95 shadow-2xl backdrop-blur-xl md:inset-x-auto md:top-16 md:right-3.5 md:bottom-[calc(14px+env(safe-area-inset-bottom,0px))] md:max-h-none md:w-[346px]">
          <div className="flex items-start justify-between border-b border-slate-200 px-3.5 py-3">
            <div className="min-w-0">
              {drawerTarget.badge !== '教室' && (
                <span
                  className={`mb-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white ${
                    drawerTarget.badge === '候補'
                      ? 'bg-green-600'
                      : drawerTarget.badge === '閉校'
                        ? 'bg-slate-500'
                        : drawerTarget.badge === '現在地'
                          ? 'bg-blue-600'
                          : 'bg-sky-600'
                  }`}
                >
                  {drawerTarget.badge}
                </span>
              )}
              <h2 className="truncate text-sm font-extrabold text-slate-900">
                {drawerTarget.title}
              </h2>
              <p className="truncate text-[11px] text-slate-500">{drawerTarget.sub}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawerTarget(null);
                if (drawerTarget.isSim) setSimPoint(null);
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {drawerTarget.isSim && (
            <div className="flex gap-2 border-b border-green-200 bg-green-50/70 px-3.5 py-2">
              <button
                type="button"
                onClick={() =>
                  setClsModal({
                    open: true,
                    editing: null,
                    preset: { status: '候補', lat: drawerTarget.lat, lng: drawerTarget.lng },
                  })
                }
                className="flex-1 rounded-lg bg-green-600 py-1.5 text-xs font-extrabold text-white"
              >
                この場所を候補として登録
              </button>
              <button
                type="button"
                onClick={() => {
                  setSimPoint(null);
                  setDrawerTarget(null);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold"
              >
                消去
              </button>
            </div>
          )}

          {/* Switch Schools vs Competitors */}
          <div className="grid grid-cols-2 gap-1 border-b border-slate-200 bg-slate-50 p-2 text-xs font-bold">
            <button
              type="button"
              onClick={() => setDrawerSection('schools')}
              className={`rounded-lg py-1.5 ${
                drawerSection === 'schools' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              圏内の学校（{drawerItems.schools.length}）
            </button>
            <button
              type="button"
              onClick={() => setDrawerSection('competitors')}
              className={`rounded-lg py-1.5 ${
                drawerSection === 'competitors'
                  ? 'bg-white text-purple-700 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              圏内の他塾（{drawerItems.competitors.length}）
            </button>
          </div>

          {drawerSection === 'schools' ? (
            <>
              <div className="flex items-center gap-1 border-b border-slate-200 px-3 py-2">
                {(['all', 'es', 'js', 'hs', 'other'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDrawerSchoolFilter(f)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      drawerSchoolFilter === f
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {f === 'all' ? 'すべて' : f === 'es' ? '小' : f === 'js' ? '中' : f === 'hs' ? '高' : '義/等'}
                  </button>
                ))}
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
                {drawerItems.schools
                  .filter(({ school }) => {
                    if (drawerSchoolFilter === 'all') return true;
                    if (drawerSchoolFilter === 'other')
                      return school.school_type === 'cs' || school.school_type === 'ss';
                    return school.school_type === drawerSchoolFilter;
                  })
                  .map(({ school, dist }) => {
                    const gaccom = getGaccomLink(school);
                    const studentLabel = formatSchoolStudents(school);
                    const hasCount = getEffectiveStudentCount(school) !== null || Boolean(studentLabel);
                    const isResearching = researchingSchoolIds.has(school.id);
                    const hasMemo = Boolean(school.memo);
                    return (
                      <div
                        key={school.id}
                        onClick={() => mapRef.current?.focusSchool(school.id)}
                        className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 hover:border-slate-400"
                      >
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-extrabold"
                          style={{
                            borderColor: SCHOOL_TYPE_META[school.school_type].color,
                            color: SCHOOL_TYPE_META[school.school_type].color,
                          }}
                        >
                          {SCHOOL_TYPE_META[school.school_type].short}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 truncate text-xs font-bold text-slate-900">
                            <span className="truncate">{school.name}</span>
                            {hasMemo && (
                              <span className="shrink-0 rounded bg-amber-100 px-1 py-0.2 text-[9.5px] font-extrabold text-amber-800">
                                メモ
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] text-slate-500">
                            <span>
                              {OWNER_LABELS[school.owner_type]}・直線 {formatDistanceExact(dist)}
                            </span>
                            {studentLabel && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.2 font-extrabold text-blue-700">
                                {studentLabel}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isResearching}
                          title={hasCount ? 'ガッコムから生徒数を再取得' : 'AIでガッコムから生徒数を取得'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleResearchSchoolStudents(school.id);
                          }}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-extrabold transition disabled:opacity-60 ${
                            hasCount
                              ? 'border border-blue-200 bg-white text-blue-700 hover:bg-blue-50'
                              : 'bg-slate-900 text-white hover:bg-blue-700'
                          }`}
                        >
                          {isResearching ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          {isResearching ? '取得中' : hasCount ? '更新' : '生徒数'}
                        </button>
                        {gaccom.isDirect ? (
                          <a
                            href={gaccom.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="shrink-0 rounded-lg bg-blue-600 px-2 py-1 text-[10.5px] font-extrabold text-white hover:bg-blue-700"
                          >
                            ガッコム ↗
                          </a>
                        ) : (
                          <a
                            href={gaccom.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              setQuickUrlSchool(school);
                              setQuickUrlValue('');
                            }}
                            className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:border-blue-400 hover:text-blue-700"
                          >
                            検索
                          </a>
                        )}
                      </div>
                    );
                  })}
              </div>
            </>
          ) : (
            <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
              {drawerItems.competitors.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  圏内に登録済みの他塾はありません
                </div>
              ) : (
                drawerItems.competitors.map(({ comp, dist }) => (
                  <div
                    key={comp.id}
                    onClick={() => mapRef.current?.focusCompetitor(comp.id)}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 hover:border-purple-400"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">{comp.name}</div>
                      <div className="text-[10.5px] text-slate-500">
                        {comp.style}・直線 {formatDistanceExact(dist)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white ${
                        comp.status === 'ai_draft' ? 'bg-orange-500' : 'bg-purple-600'
                      }`}
                    >
                      {comp.status === 'ai_draft' ? 'AI未承認' : '確定'}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </aside>
      )}

      {/* Pin Relocation Control Bar */}
      {relocateTarget && (() => {
        const moved = hasRelocated(relocateTarget);
        const movedMeters = moved ? relocationDistanceMeters(relocateTarget) : 0;
        const isClassroom = relocateTarget.kind === 'classroom';
        return (
          <div className="fixed bottom-[calc(14px+env(safe-area-inset-bottom,0px))] left-1/2 z-[1500] w-[540px] max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-2xl border border-amber-300/90 bg-white/95 p-3 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white ${
                    isClassroom ? 'bg-amber-500' : 'bg-purple-600'
                  }`}
                >
                  <Move className="h-2.5 w-2.5" />
                  {isClassroom ? '教室' : '他塾'}
                </span>
                <strong className="truncate text-xs font-extrabold text-slate-900 sm:text-[13px]">
                  {relocateTarget.name}
                </strong>
                <span className="shrink-0 text-[11px] font-bold text-amber-700">
                  位置修正中
                </span>
              </div>
              <span className="hidden shrink-0 text-[11px] font-medium text-slate-500 sm:inline">
                ドラッグ または 地図クリックで移動
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-slate-600">
              <span className="sm:hidden text-slate-500">ドラッグ または タップで移動</span>
              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-700">
                <span>
                  {relocateTarget.lat.toFixed(5)}, {relocateTarget.lng.toFixed(5)}
                </span>
                {moved && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 font-sans text-[10.5px] font-extrabold text-amber-800">
                    移動 {formatDistanceExact(movedMeters)}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={!moved || relocateSaving}
                onClick={() =>
                  setRelocateTarget((prev) => (prev ? resetRelocateTarget(prev) : null))
                }
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                元に戻す
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={relocateSaving}
                  onClick={() => setRelocateTarget(null)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  disabled={!moved || relocateSaving}
                  onClick={() => void handleSaveRelocate()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {relocateSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {relocateSaving ? '保存中...' : '位置を保存'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Gaccom URL Registration Bar */}
      {quickUrlSchool && (
        <div className="fixed bottom-[calc(16px+env(safe-area-inset-bottom,0px))] left-1/2 z-[1500] w-[620px] max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-2xl border border-blue-300 bg-white/95 p-3 shadow-2xl backdrop-blur-lg">
          <form onSubmit={handleSaveQuickUrl} className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" />
              <strong className="truncate text-slate-900">{quickUrlSchool.name}</strong>
              <span className="shrink-0">のガッコムURLを登録</span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="url"
                required
                value={quickUrlValue}
                onChange={(e) => setQuickUrlValue(e.target.value)}
                placeholder="コピーしたガッコムURLを貼付"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const txt = (await navigator.clipboard.readText()).trim();
                    if (txt) setQuickUrlValue(txt);
                  } catch {
                    showToast('入力欄に Ctrl+V で貼り付けてください');
                  }
                }}
                className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold"
              >
                貼付
              </button>
              <button
                type="submit"
                className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
              >
                登録
              </button>
              <button
                type="button"
                onClick={() => setQuickUrlSchool(null)}
                className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modals */}
      <CompareModal
        open={tableModal.open}
        activeTab={tableModal.tab}
        onChangeTab={(tab) => setTableModal((prev) => ({ ...prev, tab }))}
        classrooms={classrooms}
        competitors={competitors}
        radiusMeters={radiusMeters}
        visibleOwners={visibleOwners}
        onChangeRadius={(r) => setRadiusMeters(r)}
        onSelectClassroom={(id) => {
          closeSidebarOnMobile();
          mapRef.current?.focusClassroom(id);
        }}
        onSelectCompetitor={(id) => {
          closeSidebarOnMobile();
          mapRef.current?.focusCompetitor(id);
        }}
        onAddClassroom={() => setClsModal({ open: true, editing: null })}
        onEditClassroom={(cls) => setClsModal({ open: true, editing: cls })}
        onDeleteClassroom={handleDeleteClassroom}
        onAddCompetitor={() => setCompModal({ open: true, editing: null })}
        onEditCompetitor={(comp) => setCompModal({ open: true, editing: comp })}
        onDeleteCompetitor={handleDeleteCompetitor}
        onClose={() => setTableModal((prev) => ({ ...prev, open: false }))}
      />

      <AiResearchModal
        open={aiOpen}
        classrooms={classrooms}
        draftCompetitors={draftCompetitors}
        mapCenter={mapRef.current?.getCenter() || { lat: 33.59, lng: 130.42 }}
        defaultRadius={radiusMeters}
        onRefreshData={loadAllData}
        onFocusCompetitor={(id) => mapRef.current?.focusCompetitor(id)}
        onClose={() => setAiOpen(false)}
      />

      <ClassroomModal
        open={clsModal.open}
        editing={clsModal.editing}
        preset={clsModal.preset}
        onSaved={(saved, isNew) => {
          setClassrooms((prev) =>
            isNew ? [...prev, saved] : prev.map((c) => (c.id === saved.id ? saved : c)),
          );
          if (isNew && simPoint) {
            setSimPoint(null);
            setSimMode(false);
          }
          showToast(`「${saved.name}」をDBに保存しました`);
          if (!tableModal.open) {
            setTimeout(() => mapRef.current?.focusClassroom(saved.id), 150);
          }
        }}
        onDeleted={handleDeleteClassroom}
        onClose={() => setClsModal({ open: false, editing: null })}
      />

      <CompetitorModal
        open={compModal.open}
        editing={compModal.editing}
        onSaved={async () => {
          await loadAllData();
          showToast('他塾情報をDBに保存しました');
        }}
        onDeleted={async () => {
          await loadAllData();
          showToast('他塾を削除しました');
        }}
        onClose={() => setCompModal({ open: false, editing: null })}
      />

      <SchoolNoteModal
        school={noteSchool}
        onSaved={(updated) => {
          setSchools((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
          showToast(`「${updated.name}」のメモ・URLをDBに保存しました`);
        }}
        onClose={() => setNoteSchool(null)}
      />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-[calc(20px+env(safe-area-inset-bottom,0px))] left-1/2 z-[3000] max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-full bg-slate-900/95 px-5 py-2.5 text-center text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
