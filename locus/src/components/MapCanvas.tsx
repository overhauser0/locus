'use client';

import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import L from 'leaflet';
import 'leaflet.markercluster';
import {
  formatDistance,
  formatDistanceExact,
  formatSchoolStudents,
  getEffectiveStudentCount,
  getGaccomLink,
  getGoogleMapsCoordUrl,
  haversineMeters,
  OWNER_LABELS,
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
import type { UserLocation } from '@/lib/geolocation';
import type { RelocatePinTarget } from '@/lib/relocate-pin';

const MAX_PLAIN_MARKERS = 800;

const CLS_PIN_STYLE: Record<
  ClassroomStatus | '仮置き',
  { fill: string; stroke: string; circle: string; dashArray: string | null }
> = {
  教室: { fill: '#eab308', stroke: '#a16207', circle: '#ca8a04', dashArray: null },
  候補: { fill: '#16a34a', stroke: '#15803d', circle: '#16a34a', dashArray: '6 5' },
  閉校: { fill: '#64748b', stroke: '#334155', circle: '#64748b', dashArray: '3 5' },
  仮置き: { fill: '#0284c7', stroke: '#0369a1', circle: '#0284c7', dashArray: '6 5' },
};

const escHtml = (str: unknown) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const escJsString = (str: string) =>
  escHtml(JSON.stringify(str));

const buildClassroomSvgIcon = (status: ClassroomStatus | '仮置き', className = '') => {
  const s = CLS_PIN_STYLE[status];
  return L.divIcon({
    className,
    html: `<div class="cls-svg-pin">
      <svg width="32" height="40" viewBox="0 0 32 40" fill="none">
        <path d="M16 1.5C8.544 1.5 2.5 7.544 2.5 15C2.5 24.4 14.3 36.8 15.3 37.8C15.69 38.19 16.31 38.19 16.7 37.8C17.7 36.8 29.5 24.4 29.5 15C29.5 7.544 23.456 1.5 16 1.5Z" fill="${s.fill}" stroke="#FFFFFF" stroke-width="2.4"/>
        <path d="M16 2.5C9.096 2.5 3.5 8.096 3.5 15C3.5 23.6 14.1 35.1 16 37C17.9 35.1 28.5 23.6 28.5 15C28.5 8.096 22.904 2.5 16 2.5Z" stroke="${s.stroke}" stroke-opacity="0.35" stroke-width="1"/>
        <circle cx="16" cy="14.5" r="5" fill="#FFFFFF" fill-opacity="0.95"/>
      </svg>
    </div>`,
    iconSize: [32, 40],
    iconAnchor: [16, 38],
    popupAnchor: [0, -34],
  });
};

const buildCompetitorDivIcon = (status: CompetitorStatus, className = '') => {
  const spec: Record<CompetitorStatus, { cls: string; text: string }> = {
    active: { cls: 'active', text: '塾' },
    ai_draft: { cls: 'ai_draft', text: 'AI' },
    closed: { cls: 'closed', text: '閉' },
    rejected: { cls: 'closed', text: '×' },
  };
  const s = spec[status];
  return L.divIcon({
    className,
    html: `<div class="comp-pin ${s.cls}"><span>${s.text}</span></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -14],
  });
};

const buildPopupIconBar = (
  lat: number,
  lng: number,
  editAction: string,
  editTitle: string,
) => `
  <div class="popup-icon-actions">
    <a class="popup-icon-btn map-btn" href="${escHtml(getGoogleMapsCoordUrl(lat, lng))}" target="_blank" rel="noopener noreferrer" title="Googleマップで開く（座標）">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
    </a>
    <button type="button" class="popup-icon-btn edit-btn" onclick="${editAction}" title="${escHtml(editTitle)}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
    </button>
    <button type="button" class="popup-icon-btn close-btn" onclick="window.__locusMap.closePopup()" title="閉じる">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  </div>
`;

const MOVE_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/></svg>';

export interface MapCanvasHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitClassrooms: () => void;
  focusClassroom: (id: string) => void;
  focusSchool: (id: string) => void;
  focusCompetitor: (id: string) => void;
  zoomForRelocate: (lat: number, lng: number) => void;
  getCenter: () => { lat: number; lng: number };
}

interface MapCanvasProps {
  schools: School[];
  filteredSchools: School[];
  classrooms: Classroom[];
  competitors: Competitor[];
  visibleClsStatuses: Set<ClassroomStatus>;
  visibleCompStatuses: Set<CompetitorStatus>;
  visibleOwners: Set<OwnerType>;
  useClustering: boolean;
  showCircles: boolean;
  radiusMeters: number;
  circleTargets: Set<ClassroomStatus>;
  simMode: boolean;
  simPoint: { lat: number; lng: number } | null;
  relocateTarget: RelocatePinTarget | null;
  userLocation: UserLocation | null;
  researchingSchoolIds: Set<string>;
  onMapClickForSim: (lat: number, lng: number) => void;
  onStartRelocateClassroom: (id: string) => void;
  onStartRelocateCompetitor: (id: string) => void;
  onRelocateMove: (lat: number, lng: number) => void;
  onViewportLimitChange: (info: { limited: boolean; totalInView: number }) => void;
  onEditClassroom: (id: string) => void;
  onAnalyzeClassroom: (id: string) => void;
  onEditSchoolNote: (id: string) => void;
  onResearchSchoolStudents: (id: string) => void;
  onGaccomSearchClick: (id: string) => void;
  onEditCompetitor: (id: string) => void;
  onApproveCompetitor: (id: string) => void;
  onRejectCompetitor: (id: string) => void;
  onAnalyzeUserLocation: (lat: number, lng: number) => void;
  onRegisterCandidateAtLocation: (lat: number, lng: number) => void;
  onClearUserLocation: () => void;
}

declare global {
  interface Window {
    __locusMap?: {
      closePopup: () => void;
      editClassroom: (id: string) => void;
      relocateClassroom: (id: string) => void;
      analyzeClassroom: (id: string) => void;
      editSchoolNote: (id: string) => void;
      researchSchoolStudents: (id: string) => void;
      gaccomSearch: (id: string) => void;
      editCompetitor: (id: string) => void;
      relocateCompetitor: (id: string) => void;
      approveCompetitor: (id: string) => void;
      rejectCompetitor: (id: string) => void;
      analyzeUserLocation: (lat: number, lng: number) => void;
      registerCandidateAtLocation: (lat: number, lng: number) => void;
      clearUserLocation: () => void;
    };
  }
}

const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas(props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterLayerRef = useRef<L.MarkerClusterGroup | null>(null);
  const plainLayerRef = useRef<L.LayerGroup | null>(null);
  const classroomLayerRef = useRef<L.LayerGroup | null>(null);
  const competitorLayerRef = useRef<L.LayerGroup | null>(null);
  const circleLayerRef = useRef<L.LayerGroup | null>(null);
  const simLayerRef = useRef<L.LayerGroup | null>(null);
  const relocateLayerRef = useRef<L.LayerGroup | null>(null);
  const relocateStateRef = useRef<{
    key: string;
    marker: L.Marker;
    line: L.Polyline;
    circle: L.Circle | null;
  } | null>(null);
  const userLocLayerRef = useRef<L.LayerGroup | null>(null);

  const schoolMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const clsMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const compMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const openSchoolPopupIdRef = useRef<string | null>(null);
  const prevSchoolLayoutRef = useRef<{ useClustering: boolean; ids: string[] } | null>(null);
  const iconsRef = useRef<{
    school: Record<SchoolType, L.DivIcon>;
    schoolNote: Record<SchoolType, L.DivIcon>;
    cls: Record<ClassroomStatus | '仮置き', L.DivIcon>;
    comp: Record<CompetitorStatus, L.DivIcon>;
  } | null>(null);

  const propsRef = useRef(props);
  propsRef.current = props;

  const getNearestActiveClassroom = (lat: number, lng: number) => {
    let best: { cls: Classroom; dist: number } | null = null;
    for (const c of propsRef.current.classrooms) {
      if (c.status !== '教室') continue;
      const d = haversineMeters(lat, lng, c.lat, c.lng);
      if (!best || d < best.dist) best = { cls: c, dist: d };
    }
    return best;
  };

  const hasSchoolMetadata = (s: School) =>
    Boolean(s.gaccom_url || s.student_count !== null || s.students_text || s.memo);

  const buildSchoolPopup = (schoolInput: School) => {
    const s = propsRef.current.schools.find((x) => x.id === schoolInput.id) ?? schoolInput;
    const t = SCHOOL_TYPE_META[s.school_type];
    const gaccom = getGaccomLink(s);
    const nearest = getNearestActiveClassroom(s.lat, s.lng);
    const isResearching = propsRef.current.researchingSchoolIds.has(s.id);
    const effectiveCount = getEffectiveStudentCount(s);
    const studentLabel = formatSchoolStudents(s);
    const countCaption = s.school_type === 'es' ? '直近児童数（合計）' : '直近生徒数（合計）';
    const metaParts: string[] = [];
    if (s.student_count_year) metaParts.push(`${s.student_count_year}年度`);
    if (s.student_count_source === 'gaccom') metaParts.push('ガッコム');
    else if (s.student_count_source === 'mcp') metaParts.push('MCP登録');
    else if (s.student_count_source === 'manual') metaParts.push('手動入力');
    const studentMeta = metaParts.join(' ／ ');

    const studentCardHtml =
      effectiveCount !== null || studentLabel
        ? `<div class="popup-student-card">
            <div style="min-width:0;">
              <div style="font-size:10px;font-weight:700;color:#1d4ed8;">${countCaption}</div>
              <div class="popup-student-value">${
                effectiveCount !== null
                  ? `${effectiveCount.toLocaleString('ja-JP')}人`
                  : escHtml(studentLabel)
              }</div>
              ${studentMeta ? `<div class="popup-student-meta">${escHtml(studentMeta)}</div>` : ''}
            </div>
            <button type="button" class="popup-ai-fetch-btn is-refresh" ${isResearching ? 'disabled' : ''} onclick="window.__locusMap.researchSchoolStudents(${escJsString(s.id)})" title="ガッコムから直近の合計生徒数を再取得">
              ${isResearching ? '取得中...' : '再取得'}
            </button>
          </div>`
        : `<div class="popup-student-card is-empty">
            <div style="min-width:0;">
              <div style="font-size:10px;font-weight:700;color:#64748b;">${countCaption}</div>
              <div style="font-size:12px;font-weight:700;color:#94a3b8;">${isResearching ? 'ガッコムを調査中...' : '未取得'}</div>
            </div>
            <button type="button" class="popup-ai-fetch-btn" ${isResearching ? 'disabled' : ''} onclick="window.__locusMap.researchSchoolStudents(${escJsString(s.id)})" title="AIでガッコムから直近の合計生徒数を取得">
              ${isResearching ? '取得中...' : '✦ AIで取得'}
            </button>
          </div>`;

    return `
      <div>
        <div class="popup-header-row">
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            <span style="font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:99px;background:${t.color}1f;color:${t.color};">${escHtml(t.label)}</span>
            <span style="font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:99px;background:#f1f5f9;color:#475569;">${OWNER_LABELS[s.owner_type]}</span>
            <span style="font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:99px;background:#f1f5f9;color:#475569;">${escHtml(PREF_META[s.pref_code]?.name || '')}</span>
          </div>
          ${buildPopupIconBar(s.lat, s.lng, `window.__locusMap.editSchoolNote(${escJsString(s.id)})`, '生徒数・メモ・URL編集')}
        </div>
        <h3 style="margin:0 0 3px;font-size:14.5px;font-weight:800;color:#0f172a;">${escHtml(s.name)}</h3>
        <p style="margin:0 0 8px;font-size:11.5px;color:#64748b;">${escHtml(s.address || '住所情報なし')}</p>
        ${studentCardHtml}
        ${
          s.memo
            ? `<div style="font-size:11.5px;background:#fffbeb;border:1px solid #fde68a;color:#78350f;padding:7px 9px;border-radius:9px;margin-bottom:8px;">
                <div>${escHtml(s.memo)}</div>
              </div>`
            : ''
        }
        ${
          nearest
            ? `<div style="font-size:11.5px;background:#f8fafc;border:1px solid #e2e8f0;padding:6px 8px;border-radius:8px;margin-bottom:9px;color:#334155;">
                最寄り教室：<strong>${escHtml(nearest.cls.name)}</strong>（直線 ${formatDistanceExact(nearest.dist)}）
              </div>`
            : ''
        }
        ${
          gaccom.isDirect
            ? `<a class="popup-gaccom-btn is-direct" href="${escHtml(gaccom.url)}" target="_blank" rel="noopener noreferrer">ガッコム ↗</a>`
            : `<a class="popup-gaccom-btn is-search" href="${escHtml(gaccom.url)}" target="_blank" rel="noopener noreferrer" onclick="window.__locusMap.gaccomSearch(${escJsString(s.id)})">ガッコム検索</a>`
        }
      </div>
    `;
  };

  const buildClassroomPopup = (c: Classroom) => {
    const { schools, radiusMeters, visibleOwners, competitors } = propsRef.current;
    const degLat = radiusMeters / 111000 + 0.01;
    const degLng = radiusMeters / (111000 * Math.cos((c.lat * Math.PI) / 180)) + 0.01;
    let es = 0, js = 0, hs = 0, other = 0, compCount = 0;
    let totalStudents = 0, knownStudentSchools = 0;

    for (const s of schools) {
      if (!visibleOwners.has(s.owner_type)) continue;
      if (Math.abs(s.lat - c.lat) > degLat || Math.abs(s.lng - c.lng) > degLng) continue;
      if (haversineMeters(c.lat, c.lng, s.lat, s.lng) <= radiusMeters) {
        if (s.school_type === 'es') es++;
        else if (s.school_type === 'js') js++;
        else if (s.school_type === 'hs') hs++;
        else other++;

        const cnt = getEffectiveStudentCount(s);
        if (cnt !== null) {
          totalStudents += cnt;
          knownStudentSchools++;
        }
      }
    }
    for (const comp of competitors) {
      if (comp.status !== 'active' && comp.status !== 'ai_draft') continue;
      if (Math.abs(comp.lat - c.lat) > degLat || Math.abs(comp.lng - c.lng) > degLng) continue;
      if (haversineMeters(c.lat, c.lng, comp.lat, comp.lng) <= radiusMeters) compCount++;
    }
    const total = es + js + hs + other;
    const statusBadge =
      c.status === '教室'
        ? ''
        : `<span style="display:inline-block;font-size:10px;font-weight:800;padding:2px 7px;border-radius:99px;color:#fff;background:${c.status === '候補' ? '#16a34a' : '#64748b'};margin-bottom:4px;">${escHtml(c.status)}</span>`;

    return `
      <div>
        <div class="popup-header-row">
          <div style="flex:1;min-width:0;">
            ${statusBadge}
            <h3 style="margin:0;font-size:14.5px;font-weight:800;color:#0f172a;">${escHtml(c.name)}</h3>
          </div>
          ${buildPopupIconBar(c.lat, c.lng, `window.__locusMap.editClassroom(${escJsString(c.id)})`, '教室を編集')}
        </div>
        <p style="margin:2px 0 8px;font-size:11.5px;color:#64748b;">${escHtml(c.address || `${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`)}</p>
        ${c.memo ? `<div style="font-size:11.5px;background:#f8fafc;border:1px solid #e2e8f0;padding:6px 8px;border-radius:8px;margin-bottom:8px;color:#334155;">${escHtml(c.memo)}</div>` : ''}
        <div style="font-size:11.5px;background:#f8fafc;border:1px solid #e2e8f0;padding:7px 9px;border-radius:9px;margin-bottom:9px;color:#334155;">
          <strong>半径 ${formatDistance(radiusMeters)} 内：学校 ${total}校 ／ 他塾 ${compCount}校</strong><br>
          小 ${es}校 ／ 中 ${js}校 ／ 高 ${hs}校${other ? ` ／ 義・等 ${other}校` : ''}
          ${
            knownStudentSchools > 0
              ? `<div style="margin-top:4px;color:#1d4ed8;font-weight:700;">登録済生徒数計：${totalStudents.toLocaleString('ja-JP')}人（${knownStudentSchools}/${total}校）</div>`
              : ''
          }
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" onclick="window.__locusMap.analyzeClassroom(${escJsString(c.id)})" style="flex:1;border:none;background:#0f172a;color:#fff;font-weight:700;font-size:12px;padding:8px 10px;border-radius:9px;cursor:pointer;">
            圏内の学校・他塾
          </button>
          <button type="button" onclick="window.__locusMap.relocateClassroom(${escJsString(c.id)})" style="display:inline-flex;align-items:center;justify-content:center;gap:4px;border:1px solid #fcd34d;background:#fffbeb;color:#b45309;font-weight:700;font-size:12px;padding:8px 10px;border-radius:9px;cursor:pointer;white-space:nowrap;">
            ${MOVE_ICON_SVG}位置を修正
          </button>
        </div>
      </div>
    `;
  };

  const buildCompetitorPopup = (comp: Competitor) => {
    const isDraft = comp.status === 'ai_draft';
    const badgeColor = isDraft ? '#f97316' : comp.status === 'active' ? '#9333ea' : '#64748b';
    const badgeLabel = isDraft ? 'AI検出（承認待ち）' : comp.status === 'active' ? '他塾' : '閉校（他塾）';

    return `
      <div>
        <div class="popup-header-row">
          <div style="flex:1;min-width:0;">
            <span style="display:inline-block;font-size:10px;font-weight:800;padding:2px 7px;border-radius:99px;color:#fff;background:${badgeColor};margin-bottom:4px;">${badgeLabel}</span>
            <h3 style="margin:0;font-size:14px;font-weight:800;color:#0f172a;">${escHtml(comp.name)}</h3>
          </div>
          ${buildPopupIconBar(comp.lat, comp.lng, `window.__locusMap.editCompetitor(${escJsString(comp.id)})`, '他塾を編集')}
        </div>
        <p style="margin:2px 0 8px;font-size:11.5px;color:#64748b;">${escHtml(comp.address || '住所未登録')}</p>
        <div style="font-size:11.5px;background:#faf5ff;border:1px solid #e9d5ff;padding:7px 9px;border-radius:9px;margin-bottom:8px;color:#581c87;">
          ${comp.brand ? `<div><strong>ブランド：</strong>${escHtml(comp.brand)}</div>` : ''}
          <div><strong>指導形態：</strong>${escHtml(comp.style)}${comp.target_grades.length ? ` ／ 対象：${escHtml(comp.target_grades.join('・'))}` : ''}</div>
          ${comp.memo ? `<div style="margin-top:4px;color:#334155;">${escHtml(comp.memo)}</div>` : ''}
        </div>
        <div style="display:flex;gap:6px;margin-bottom:${isDraft ? '6px' : '0'};">
          ${
            comp.website_url
              ? `<a href="${escHtml(comp.website_url)}" target="_blank" rel="noopener noreferrer" style="flex:1;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;border:1px solid #d8b4fe;background:#fff;color:#7e22ce;font-weight:700;font-size:12px;padding:7px 10px;border-radius:8px;">公式サイト ↗</a>`
              : ''
          }
          <button type="button" onclick="window.__locusMap.relocateCompetitor(${escJsString(comp.id)})" style="${comp.website_url ? '' : 'flex:1;'}display:inline-flex;align-items:center;justify-content:center;gap:4px;border:1px solid #fcd34d;background:#fffbeb;color:#b45309;font-weight:700;font-size:12px;padding:7px 10px;border-radius:8px;cursor:pointer;white-space:nowrap;">
            ${MOVE_ICON_SVG}位置を修正
          </button>
        </div>
        ${
          isDraft
            ? `<div style="display:flex;gap:6px;">
                <button type="button" onclick="window.__locusMap.approveCompetitor(${escJsString(comp.id)})" style="flex:1;border:none;background:#16a34a;color:#fff;font-weight:800;font-size:12px;padding:7px;border-radius:8px;cursor:pointer;">確定する</button>
                <button type="button" onclick="window.__locusMap.rejectCompetitor(${escJsString(comp.id)})" style="flex:1;border:1px solid #fecaca;background:#fff;color:#dc2626;font-weight:700;font-size:12px;padding:7px;border-radius:8px;cursor:pointer;">却下</button>
              </div>`
            : ''
        }
      </div>
    `;
  };

  const buildUserLocationPopup = (loc: UserLocation) => {
    const { schools, radiusMeters, visibleOwners, competitors } = propsRef.current;
    const degLat = radiusMeters / 111000 + 0.01;
    const degLng = radiusMeters / (111000 * Math.cos((loc.lat * Math.PI) / 180)) + 0.01;
    let es = 0, js = 0, hs = 0, other = 0, compCount = 0;

    for (const s of schools) {
      if (!visibleOwners.has(s.owner_type)) continue;
      if (Math.abs(s.lat - loc.lat) > degLat || Math.abs(s.lng - loc.lng) > degLng) continue;
      if (haversineMeters(loc.lat, loc.lng, s.lat, s.lng) <= radiusMeters) {
        if (s.school_type === 'es') es++;
        else if (s.school_type === 'js') js++;
        else if (s.school_type === 'hs') hs++;
        else other++;
      }
    }
    for (const comp of competitors) {
      if (comp.status !== 'active' && comp.status !== 'ai_draft') continue;
      if (Math.abs(comp.lat - loc.lat) > degLat || Math.abs(comp.lng - loc.lng) > degLng) continue;
      if (haversineMeters(loc.lat, loc.lng, comp.lat, comp.lng) <= radiusMeters) compCount++;
    }
    const total = es + js + hs + other;
    const accuracyLabel = Number.isFinite(loc.accuracy)
      ? ` ／ 誤差 約${Math.round(loc.accuracy)}m`
      : '';

    return `
      <div>
        <div class="popup-header-row">
          <div style="flex:1;min-width:0;">
            <span style="display:inline-block;font-size:10px;font-weight:800;padding:2px 7px;border-radius:99px;color:#fff;background:#2563eb;margin-bottom:4px;">現在地</span>
            <h3 style="margin:0;font-size:14.5px;font-weight:800;color:#0f172a;">現在地</h3>
          </div>
          <div class="popup-icon-actions">
            <a class="popup-icon-btn map-btn" href="${escHtml(getGoogleMapsCoordUrl(loc.lat, loc.lng))}" target="_blank" rel="noopener noreferrer" title="Googleマップで開く（座標）">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
            </a>
            <button type="button" class="popup-icon-btn close-btn" onclick="window.__locusMap.closePopup()" title="閉じる">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>
        <p style="margin:2px 0 8px;font-size:11.5px;color:#64748b;">${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}${accuracyLabel}</p>
        <div style="font-size:11.5px;background:#eff6ff;border:1px solid #bfdbfe;padding:7px 9px;border-radius:9px;margin-bottom:9px;color:#1e3a8a;">
          <strong>半径 ${formatDistance(radiusMeters)} 内：学校 ${total}校 ／ 他塾 ${compCount}校</strong><br>
          小 ${es}校 ／ 中 ${js}校 ／ 高 ${hs}校${other ? ` ／ 義・等 ${other}校` : ''}
        </div>
        <button type="button" onclick="window.__locusMap.analyzeUserLocation(${loc.lat}, ${loc.lng})" style="width:100%;border:none;background:#0f172a;color:#fff;font-weight:700;font-size:12px;padding:8px 12px;border-radius:9px;cursor:pointer;margin-bottom:6px;">
          圏内の学校・他塾を見る
        </button>
        <div style="display:flex;gap:6px;">
          <button type="button" onclick="window.__locusMap.registerCandidateAtLocation(${loc.lat}, ${loc.lng})" style="flex:1;border:none;background:#16a34a;color:#fff;font-weight:800;font-size:11.5px;padding:7px 8px;border-radius:8px;cursor:pointer;">候補として登録</button>
          <button type="button" onclick="window.__locusMap.clearUserLocation()" style="border:1px solid #cbd5e1;background:#fff;color:#475569;font-weight:700;font-size:11.5px;padding:7px 10px;border-radius:8px;cursor:pointer;">消去</button>
        </div>
      </div>
    `;
  };

  const renderPlainViewportSchools = () => {
    const map = mapRef.current;
    const plain = plainLayerRef.current;
    const icons = iconsRef.current;
    if (!map || !plain || !icons || propsRef.current.useClustering) return;

    plain.clearLayers();
    schoolMarkersRef.current.clear();

    const bounds = map.getBounds().pad(0.18);
    const north = bounds.getNorth();
    const south = bounds.getSouth();
    const east = bounds.getEast();
    const west = bounds.getWest();

    const inView: School[] = [];
    for (const s of propsRef.current.filteredSchools) {
      if (s.lat >= south && s.lat <= north && s.lng >= west && s.lng <= east) {
        inView.push(s);
      }
    }

    let toRender = inView;
    if (inView.length > MAX_PLAIN_MARKERS) {
      const c = map.getCenter();
      inView.sort((a, b) => {
        const da = (a.lat - c.lat) ** 2 + (a.lng - c.lng) ** 2;
        const db = (b.lat - c.lat) ** 2 + (b.lng - c.lng) ** 2;
        return da - db;
      });
      toRender = inView.slice(0, MAX_PLAIN_MARKERS);
      propsRef.current.onViewportLimitChange({ limited: true, totalInView: inView.length });
    } else {
      propsRef.current.onViewportLimitChange({ limited: false, totalInView: inView.length });
    }

    for (const s of toRender) {
      const hasNote = hasSchoolMetadata(s);
      const marker = L.marker([s.lat, s.lng], {
        icon: hasNote ? icons.schoolNote[s.school_type] : icons.school[s.school_type],
        title: s.name,
      });
      marker.bindPopup(() => buildSchoolPopup(s), { maxWidth: 320, closeButton: false });
      marker.on('popupopen', () => {
        openSchoolPopupIdRef.current = s.id;
      });
      marker.on('popupclose', () => {
        if (openSchoolPopupIdRef.current === s.id) openSchoolPopupIdRef.current = null;
      });
      plain.addLayer(marker);
      schoolMarkersRef.current.set(s.id, marker);
    }
  };

  // Init Leaflet once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [33.59, 130.9],
      zoom: 8,
      zoomControl: false,
      preferCanvas: true,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

    // GSI Pale Map only
    L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', {
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院（淡色地図）</a>',
      maxZoom: 18,
    }).addTo(map);

    const schoolIcons = {} as Record<SchoolType, L.DivIcon>;
    const schoolNoteIcons = {} as Record<SchoolType, L.DivIcon>;
    for (const [k, meta] of Object.entries(SCHOOL_TYPE_META) as [SchoolType, { short: string }][]) {
      schoolIcons[k] = L.divIcon({
        className: '',
        html: `<div class="school-pin ${k}">${meta.short}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        popupAnchor: [0, -13],
      });
      schoolNoteIcons[k] = L.divIcon({
        className: '',
        html: `<div class="school-pin ${k} has-note">${meta.short}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        popupAnchor: [0, -13],
      });
    }

    iconsRef.current = {
      school: schoolIcons,
      schoolNote: schoolNoteIcons,
      cls: {
        教室: buildClassroomSvgIcon('教室'),
        候補: buildClassroomSvgIcon('候補'),
        閉校: buildClassroomSvgIcon('閉校'),
        仮置き: buildClassroomSvgIcon('仮置き'),
      },
      comp: {
        active: buildCompetitorDivIcon('active'),
        ai_draft: buildCompetitorDivIcon('ai_draft'),
        closed: buildCompetitorDivIcon('closed'),
        rejected: buildCompetitorDivIcon('rejected'),
      },
    };

    const cluster = L.markerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 52,
      disableClusteringAtZoom: 15,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
    });
    const plain = L.layerGroup();
    const circles = L.layerGroup().addTo(map);
    const comps = L.layerGroup().addTo(map);
    const cls = L.layerGroup().addTo(map);
    const sim = L.layerGroup().addTo(map);
    const relocate = L.layerGroup().addTo(map);
    const userLoc = L.layerGroup().addTo(map);

    map.addLayer(cluster);
    mapRef.current = map;
    clusterLayerRef.current = cluster;
    plainLayerRef.current = plain;
    circleLayerRef.current = circles;
    competitorLayerRef.current = comps;
    classroomLayerRef.current = cls;
    simLayerRef.current = sim;
    relocateLayerRef.current = relocate;
    userLocLayerRef.current = userLoc;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (propsRef.current.relocateTarget) {
        propsRef.current.onRelocateMove(e.latlng.lat, e.latlng.lng);
        return;
      }
      if (propsRef.current.simMode) {
        propsRef.current.onMapClickForSim(e.latlng.lat, e.latlng.lng);
      }
    });

    let timer: ReturnType<typeof setTimeout>;
    map.on('moveend', () => {
      if (propsRef.current.useClustering) return;
      clearTimeout(timer);
      timer = setTimeout(() => renderPlainViewportSchools(), 120);
    });

    window.__locusMap = {
      closePopup: () => map.closePopup(),
      editClassroom: (id) => propsRef.current.onEditClassroom(id),
      relocateClassroom: (id) => {
        map.closePopup();
        propsRef.current.onStartRelocateClassroom(id);
      },
      analyzeClassroom: (id) => propsRef.current.onAnalyzeClassroom(id),
      editSchoolNote: (id) => propsRef.current.onEditSchoolNote(id),
      researchSchoolStudents: (id) => propsRef.current.onResearchSchoolStudents(id),
      gaccomSearch: (id) => propsRef.current.onGaccomSearchClick(id),
      editCompetitor: (id) => propsRef.current.onEditCompetitor(id),
      relocateCompetitor: (id) => {
        map.closePopup();
        propsRef.current.onStartRelocateCompetitor(id);
      },
      approveCompetitor: (id) => propsRef.current.onApproveCompetitor(id),
      rejectCompetitor: (id) => propsRef.current.onRejectCompetitor(id),
      analyzeUserLocation: (lat, lng) => propsRef.current.onAnalyzeUserLocation(lat, lng),
      registerCandidateAtLocation: (lat, lng) =>
        propsRef.current.onRegisterCandidateAtLocation(lat, lng),
      clearUserLocation: () => propsRef.current.onClearUserLocation(),
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Re-render Schools (update in-place when only metadata changed so open popups stay open)
  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterLayerRef.current;
    const plain = plainLayerRef.current;
    const icons = iconsRef.current;
    if (!map || !cluster || !plain || !icons) return;

    const prev = prevSchoolLayoutRef.current;
    const sameLayout =
      prev !== null &&
      prev.useClustering === props.useClustering &&
      prev.ids.length === props.filteredSchools.length &&
      prev.ids.every((id, idx) => id === props.filteredSchools[idx]?.id);

    if (sameLayout) {
      for (const s of props.filteredSchools) {
        const marker = schoolMarkersRef.current.get(s.id);
        if (!marker) continue;
        const targetIcon = hasSchoolMetadata(s)
          ? icons.schoolNote[s.school_type]
          : icons.school[s.school_type];
        if (marker.getIcon() !== targetIcon) {
          marker.setIcon(targetIcon);
        }
      }
      const openId = openSchoolPopupIdRef.current;
      if (openId) {
        const marker = schoolMarkersRef.current.get(openId);
        const latest = props.schools.find((x) => x.id === openId);
        if (marker && latest && marker.isPopupOpen()) {
          marker.setPopupContent(buildSchoolPopup(latest));
        }
      }
      return;
    }

    prevSchoolLayoutRef.current = {
      useClustering: props.useClustering,
      ids: props.filteredSchools.map((s) => s.id),
    };

    cluster.clearLayers();
    plain.clearLayers();
    schoolMarkersRef.current.clear();

    if (props.useClustering) {
      props.onViewportLimitChange({ limited: false, totalInView: 0 });
      if (map.hasLayer(plain)) map.removeLayer(plain);
      if (!map.hasLayer(cluster)) map.addLayer(cluster);

      const markers: L.Marker[] = [];
      for (const s of props.filteredSchools) {
        const hasNote = hasSchoolMetadata(s);
        const m = L.marker([s.lat, s.lng], {
          icon: hasNote ? icons.schoolNote[s.school_type] : icons.school[s.school_type],
          title: s.name,
        });
        m.bindPopup(() => buildSchoolPopup(s), { maxWidth: 320, closeButton: false });
        m.on('popupopen', () => {
          openSchoolPopupIdRef.current = s.id;
        });
        m.on('popupclose', () => {
          if (openSchoolPopupIdRef.current === s.id) openSchoolPopupIdRef.current = null;
        });
        markers.push(m);
        schoolMarkersRef.current.set(s.id, m);
      }
      cluster.addLayers(markers);
    } else {
      if (map.hasLayer(cluster)) map.removeLayer(cluster);
      if (!map.hasLayer(plain)) map.addLayer(plain);
      renderPlainViewportSchools();
    }
  }, [props.filteredSchools, props.useClustering, props.schools]);

  // Refresh open school popup immediately when AI loading state changes
  useEffect(() => {
    const openId = openSchoolPopupIdRef.current;
    if (!openId) return;
    const marker = schoolMarkersRef.current.get(openId);
    const latest = props.schools.find((x) => x.id === openId);
    if (marker && latest && marker.isPopupOpen()) {
      marker.setPopupContent(buildSchoolPopup(latest));
    }
  }, [props.researchingSchoolIds, props.schools]);

  // Re-render Classrooms & Circles
  useEffect(() => {
    const clsLayer = classroomLayerRef.current;
    const circleLayer = circleLayerRef.current;
    const icons = iconsRef.current;
    if (!clsLayer || !circleLayer || !icons) return;

    clsLayer.clearLayers();
    circleLayer.clearLayers();
    clsMarkersRef.current.clear();

    const relocatingClsId =
      props.relocateTarget?.kind === 'classroom' ? props.relocateTarget.id : null;

    for (const c of props.classrooms) {
      if (!props.visibleClsStatuses.has(c.status)) continue;
      if (relocatingClsId === c.id) continue;
      const m = L.marker([c.lat, c.lng], {
        icon: icons.cls[c.status],
        zIndexOffset: c.status === '教室' ? 1000 : c.status === '候補' ? 920 : 840,
        title: c.status === '教室' ? c.name : `${c.name}（${c.status}）`,
      });
      m.bindPopup(() => buildClassroomPopup(c), { maxWidth: 320, closeButton: false });
      m.addTo(clsLayer);
      clsMarkersRef.current.set(c.id, m);

      if (props.showCircles && props.circleTargets.has(c.status)) {
        const st = CLS_PIN_STYLE[c.status];
        L.circle([c.lat, c.lng], {
          radius: props.radiusMeters,
          color: st.circle,
          weight: 2,
          opacity: 0.78,
          fillColor: st.fill,
          fillOpacity: 0.1,
          dashArray: st.dashArray || undefined,
          interactive: false,
        }).addTo(circleLayer);
      }
    }
  }, [
    props.classrooms,
    props.visibleClsStatuses,
    props.showCircles,
    props.radiusMeters,
    props.circleTargets,
    props.relocateTarget?.kind,
    props.relocateTarget?.id,
  ]);

  // Re-render Competitors
  useEffect(() => {
    const layer = competitorLayerRef.current;
    const icons = iconsRef.current;
    if (!layer || !icons) return;

    layer.clearLayers();
    compMarkersRef.current.clear();

    const relocatingCompId =
      props.relocateTarget?.kind === 'competitor' ? props.relocateTarget.id : null;

    for (const comp of props.competitors) {
      if (!props.visibleCompStatuses.has(comp.status)) continue;
      if (relocatingCompId === comp.id) continue;
      const m = L.marker([comp.lat, comp.lng], {
        icon: icons.comp[comp.status],
        zIndexOffset: comp.status === 'ai_draft' ? 880 : 750,
        title: comp.name,
      });
      m.bindPopup(() => buildCompetitorPopup(comp), { maxWidth: 310, closeButton: false });
      m.addTo(layer);
      compMarkersRef.current.set(comp.id, m);
    }
  }, [
    props.competitors,
    props.visibleCompStatuses,
    props.relocateTarget?.kind,
    props.relocateTarget?.id,
  ]);

  // Re-render Relocate Pin (draggable + click-to-move with origin indicator & preview circle)
  useEffect(() => {
    const layer = relocateLayerRef.current;
    if (!layer) return;

    const t = props.relocateTarget;
    if (!t) {
      layer.clearLayers();
      relocateStateRef.current = null;
      return;
    }

    const cls =
      t.kind === 'classroom' ? props.classrooms.find((c) => c.id === t.id) ?? null : null;
    const comp =
      t.kind === 'competitor' ? props.competitors.find((c) => c.id === t.id) ?? null : null;
    const clsStatus: ClassroomStatus = cls?.status ?? '教室';
    const compStatus: CompetitorStatus = comp?.status ?? 'active';
    const showPreviewCircle =
      t.kind === 'classroom' && props.showCircles && props.circleTargets.has(clsStatus);

    const key =
      t.kind === 'classroom'
        ? `cls:${t.id}:${clsStatus}:${t.originalLat}:${t.originalLng}:${showPreviewCircle}:${props.radiusMeters}`
        : `comp:${t.id}:${compStatus}:${t.originalLat}:${t.originalLng}`;

    if (relocateStateRef.current && relocateStateRef.current.key === key) {
      relocateStateRef.current.marker.setLatLng([t.lat, t.lng]);
      relocateStateRef.current.line.setLatLngs([
        [t.originalLat, t.originalLng],
        [t.lat, t.lng],
      ]);
      relocateStateRef.current.circle?.setLatLng([t.lat, t.lng]);
      return;
    }

    layer.clearLayers();

    let previewCircle: L.Circle | null = null;
    if (showPreviewCircle) {
      const st = CLS_PIN_STYLE[clsStatus];
      previewCircle = L.circle([t.lat, t.lng], {
        radius: props.radiusMeters,
        color: st.circle,
        weight: 2,
        opacity: 0.85,
        fillColor: st.fill,
        fillOpacity: 0.14,
        dashArray: '6 5',
        interactive: false,
      }).addTo(layer);
    }

    L.marker([t.originalLat, t.originalLng], {
      icon: L.divIcon({
        className: '',
        html: '<div class="relocate-origin-dot"></div>',
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      }),
      interactive: false,
      zIndexOffset: 1300,
    }).addTo(layer);

    const line = L.polyline(
      [
        [t.originalLat, t.originalLng],
        [t.lat, t.lng],
      ],
      {
        color: '#d97706',
        weight: 2,
        dashArray: '5 5',
        opacity: 0.9,
        interactive: false,
      },
    ).addTo(layer);

    const activeIcon =
      t.kind === 'classroom'
        ? buildClassroomSvgIcon(clsStatus, 'relocate-active-marker')
        : buildCompetitorDivIcon(compStatus, 'relocate-active-marker');

    const marker = L.marker([t.lat, t.lng], {
      icon: activeIcon,
      draggable: true,
      autoPan: true,
      zIndexOffset: 1500,
      title: `${t.name}（ドラッグまたは地図クリックで移動）`,
    }).addTo(layer);

    marker.on('drag', () => {
      const ll = marker.getLatLng();
      line.setLatLngs([
        [t.originalLat, t.originalLng],
        [ll.lat, ll.lng],
      ]);
      previewCircle?.setLatLng(ll);
    });

    marker.on('dragend', () => {
      const ll = marker.getLatLng();
      propsRef.current.onRelocateMove(ll.lat, ll.lng);
    });

    relocateStateRef.current = {
      key,
      marker,
      line,
      circle: previewCircle,
    };
  }, [
    props.relocateTarget,
    props.classrooms,
    props.competitors,
    props.showCircles,
    props.radiusMeters,
    props.circleTargets,
  ]);

  // Re-render Simulation Pin
  useEffect(() => {
    const sim = simLayerRef.current;
    const icons = iconsRef.current;
    if (!sim || !icons) return;
    sim.clearLayers();
    if (!props.simPoint) return;

    L.circle([props.simPoint.lat, props.simPoint.lng], {
      radius: props.radiusMeters,
      color: '#0284c7',
      weight: 2.2,
      opacity: 0.88,
      fillColor: '#0284c7',
      fillOpacity: 0.12,
      dashArray: '6 5',
      interactive: false,
    }).addTo(sim);

    L.marker([props.simPoint.lat, props.simPoint.lng], {
      icon: icons.cls['仮置き'],
      zIndexOffset: 1200,
      title: '候補（仮置き）',
    }).addTo(sim);
  }, [props.simPoint, props.radiusMeters]);

  // Re-render Current User Location Pin & Accuracy Circle
  useEffect(() => {
    const layer = userLocLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const loc = props.userLocation;
    if (!loc) return;

    if (Number.isFinite(loc.accuracy) && loc.accuracy > 0) {
      L.circle([loc.lat, loc.lng], {
        radius: Math.max(loc.accuracy, 15),
        color: '#2563eb',
        weight: 1.5,
        opacity: 0.45,
        fillColor: '#3b82f6',
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(layer);
    }

    const marker = L.marker([loc.lat, loc.lng], {
      icon: L.divIcon({
        className: '',
        html: '<div class="user-loc-pin"></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
        popupAnchor: [0, -12],
      }),
      zIndexOffset: 1150,
      title: '現在地',
    });
    marker.bindPopup(() => buildUserLocationPopup(loc), { maxWidth: 310, closeButton: false });
    marker.addTo(layer);
  }, [props.userLocation]);

  useImperativeHandle(ref, () => ({
    flyTo: (lat, lng, zoom = 14) => {
      mapRef.current?.flyTo([lat, lng], zoom, { duration: 0.65 });
    },
    fitClassrooms: () => {
      const map = mapRef.current;
      if (!map) return;
      const vis = propsRef.current.classrooms.filter((c) =>
        propsRef.current.visibleClsStatuses.has(c.status),
      );
      if (vis.length === 0) return;
      const bounds = L.latLngBounds(vis.map((c) => [c.lat, c.lng] as [number, number]));
      map.fitBounds(bounds.pad(0.25), { maxZoom: 13 });
    },
    focusClassroom: (id) => {
      const c = propsRef.current.classrooms.find((x) => x.id === id);
      if (!c || !mapRef.current) return;
      mapRef.current.flyTo([c.lat, c.lng], Math.max(mapRef.current.getZoom(), 14), { duration: 0.6 });
      setTimeout(() => clsMarkersRef.current.get(id)?.openPopup(), 650);
    },
    focusSchool: (id) => {
      const s = propsRef.current.schools.find((x) => x.id === id);
      if (!s || !mapRef.current) return;
      mapRef.current.flyTo([s.lat, s.lng], 16, { duration: 0.65 });
      setTimeout(() => {
        if (!propsRef.current.useClustering) renderPlainViewportSchools();
        const m = schoolMarkersRef.current.get(id);
        if (!m) return;
        if (propsRef.current.useClustering && clusterLayerRef.current) {
          clusterLayerRef.current.zoomToShowLayer(m, () => m.openPopup());
        } else {
          m.openPopup();
        }
      }, 700);
    },
    focusCompetitor: (id) => {
      const comp = propsRef.current.competitors.find((x) => x.id === id);
      if (!comp || !mapRef.current) return;
      mapRef.current.flyTo([comp.lat, comp.lng], Math.max(mapRef.current.getZoom(), 15), { duration: 0.6 });
      setTimeout(() => compMarkersRef.current.get(id)?.openPopup(), 650);
    },
    zoomForRelocate: (lat, lng) => {
      const map = mapRef.current;
      if (!map) return;
      map.closePopup();
      map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.45 });
    },
    getCenter: () => {
      const c = mapRef.current?.getCenter();
      return c ? { lat: c.lat, lng: c.lng } : { lat: 33.59, lng: 130.42 };
    },
  }));

  return (
    <div
      className={`absolute inset-0 z-0 h-full w-full ${
        props.relocateTarget
          ? 'map-relocating map-crosshair'
          : props.simMode
            ? 'map-crosshair'
            : ''
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
});

export default MapCanvas;
