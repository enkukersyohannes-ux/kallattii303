import React, {useEffect, useMemo, useRef, useState} from 'react';
import L from 'leaflet';
import {Building2, Crosshair, MapPin, Scale, Shield, ShieldCheck} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';

export type SafePlaceCategory = 'hospital' | 'police' | 'shelter' | 'legal';

interface SafePlaceItem {
  id: string;
  name: string;
  city: string;
  category: SafePlaceCategory;
  lat: number;
  lng: number;
  note: string;
}

const ETHIOPIA_SAFE_PLACES: SafePlaceItem[] = [
  {
    id: 'gandhi-hospital',
    name: 'Gandhi Memorial Hospital (One-Stop Center)',
    city: 'Addis Ababa',
    category: 'hospital',
    lat: 9.0124,
    lng: 38.7554,
    note: '24h maternal & survivor medical care',
  },
  {
    id: 'black-lion',
    name: 'Tikur Anbessa Specialized Hospital',
    city: 'Addis Ababa',
    category: 'hospital',
    lat: 9.0206,
    lng: 38.7495,
    note: 'Emergency medical care',
  },
  {
    id: 'adama-hospital',
    name: 'Adama Hospital Medical College',
    city: 'Adama',
    category: 'hospital',
    lat: 8.5414,
    lng: 39.2685,
    note: 'Regional emergency & one-stop medical unit',
  },
  {
    id: 'hawassa-hospital',
    name: 'Hawassa University Referral Hospital',
    city: 'Hawassa',
    category: 'hospital',
    lat: 7.0372,
    lng: 38.4682,
    note: 'Emergency medical support',
  },
  {
    id: 'addis-wcpu',
    name: 'Addis Ababa Police — Women & Child Protection Unit',
    city: 'Addis Ababa (Arada)',
    category: 'police',
    lat: 9.0332,
    lng: 38.7524,
    note: 'Trained female protection officers (991 / 911)',
  },
  {
    id: 'bahirdar-wcpu',
    name: 'Bahir Dar Regional Police Protection Desk',
    city: 'Bahir Dar',
    category: 'police',
    lat: 11.5936,
    lng: 37.3908,
    note: 'Regional police protection unit',
  },
  {
    id: 'awsad-shelter',
    name: 'AWSAD Women Safe Shelter Desk',
    city: 'Addis Ababa (Intake Office)',
    category: 'shelter',
    lat: 9.0054,
    lng: 38.7798,
    note: 'Safe housing & counseling intake',
  },
  {
    id: 'ewla-hq',
    name: 'Ethiopian Women Lawyers Association (EWLA)',
    city: 'Addis Ababa',
    category: 'legal',
    lat: 9.0168,
    lng: 38.7652,
    note: 'Free confidential legal aid for women',
  },
  {
    id: 'ewla-hawassa',
    name: 'EWLA Regional Legal Aid Desk',
    city: 'Hawassa',
    category: 'legal',
    lat: 7.0584,
    lng: 38.4765,
    note: 'Regional women legal aid office',
  },
];

interface SafeMapTabProps {
  onLocationUpdated?: (coords: {lat: number; lng: number}) => void;
}

export const SafeMapTab: React.FC<SafeMapTabProps> = ({onLocationUpdated}) => {
  const {t} = useI18n();
  const [filter, setFilter] = useState<'all' | SafePlaceCategory>('all');
  const [userCoords, setUserCoords] = useState<{lat: number; lng: number} | null>(null);
  const [gpsError, setGpsError] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const filteredPlaces = useMemo(
    () =>
      filter === 'all'
        ? ETHIOPIA_SAFE_PLACES
        : ETHIOPIA_SAFE_PLACES.filter((p) => p.category === filter),
    [filter]
  );

  // Initialize OpenStreetMap via Leaflet
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [9.018, 38.76],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Update markers whenever filter or user location changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    filteredPlaces.forEach((place) => {
      const color =
        place.category === 'hospital'
          ? '#C85A77'
          : place.category === 'police'
            ? '#3D6B52'
            : place.category === 'shelter'
              ? '#6F5899'
              : '#8A6D3B';

      const marker = L.circleMarker([place.lat, place.lng], {
        radius: 9,
        fillColor: color,
        color: '#FFFFFF',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.92,
      });

      marker.bindPopup(
        `<strong>${place.name}</strong><br/><span>${place.city} — ${place.note}</span>`
      );
      marker.addTo(group);
    });

    if (userCoords) {
      L.circleMarker([userCoords.lat, userCoords.lng], {
        radius: 10,
        fillColor: '#2B2629',
        color: '#F9E8EC',
        weight: 3,
        fillOpacity: 1,
      })
        .bindPopup('📍')
        .addTo(group);
    }
  }, [filteredPlaces, userCoords]);

  const handleLocate = () => {
    setGpsError(false);
    if (!navigator.geolocation) {
      setGpsError(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {lat: pos.coords.latitude, lng: pos.coords.longitude};
        setUserCoords(coords);
        onLocationUpdated?.(coords);
        mapInstanceRef.current?.setView([coords.lat, coords.lng], 13);
      },
      () => {
        setGpsError(true);
      },
      {enableHighAccuracy: true, timeout: 8000}
    );
  };

  const focusPlace = (place: SafePlaceItem) => {
    mapInstanceRef.current?.setView([place.lat, place.lng], 14);
  };

  const filterButtons: Array<{id: 'all' | SafePlaceCategory; labelKey: TranslationKey}> = [
    {id: 'all', labelKey: 'map.filterAll'},
    {id: 'hospital', labelKey: 'map.filterHospital'},
    {id: 'police', labelKey: 'map.filterPolice'},
    {id: 'shelter', labelKey: 'map.filterShelter'},
    {id: 'legal', labelKey: 'map.filterLegal'},
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-[#2B2629]">{t('map.title')}</h2>
            <p className="mt-0.5 text-sm text-[#6A6066]">{t('map.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={handleLocate}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#3D6B52] px-4 py-2 text-sm font-medium text-white hover:bg-[#315843]"
          >
            <Crosshair className="h-4 w-4" />
            <span>{t('map.findMyLocation')}</span>
          </button>
        </div>

        <p className="rounded-2xl bg-[#E8F0E9]/75 p-3 text-xs text-[#2B4D3B]">
          {t('map.gpsPrivacyNotice')}
        </p>

        {gpsError && (
          <p className="rounded-2xl bg-[#F9E8EC] p-3 text-xs font-medium text-[#8C2B45]">
            {t('map.gpsError')}
          </p>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-2">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-xs sm:text-sm font-medium transition ${
                filter === btn.id
                  ? 'bg-[#6F5899] text-white'
                  : 'bg-[#FCF8F5] text-[#2B2629] border border-[#2B2629]/10 hover:bg-[#EAE3F5]'
              }`}
            >
              {t(btn.labelKey)}
            </button>
          ))}
        </div>

        {/* OpenStreetMap Canvas */}
        <div
          ref={mapContainerRef}
          className="h-72 sm:h-80 w-full overflow-hidden rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5]"
        />
        <p className="text-xs text-[#6A6066]">{t('map.offlineMapNote')}</p>

        {/* Accessible Safe Places List */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {filteredPlaces.map((place) => (
            <button
              key={place.id}
              type="button"
              onClick={() => focusPlace(place)}
              className="flex items-start gap-3 rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5] p-3.5 text-start transition hover:border-[#6F5899]"
            >
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#6F5899] shadow-sm">
                {place.category === 'hospital' && <Building2 className="h-4 w-4 text-[#C85A77]" />}
                {place.category === 'police' && <Shield className="h-4 w-4 text-[#3D6B52]" />}
                {place.category === 'shelter' && <ShieldCheck className="h-4 w-4 text-[#6F5899]" />}
                {place.category === 'legal' && <Scale className="h-4 w-4 text-[#8A6D3B]" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#2B2629]">{place.name}</p>
                <p className="text-xs text-[#6A6066]">
                  <MapPin className="inline h-3 w-3 me-1" />
                  {place.city} · {place.note}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* What Happens Next Guide (Grade 3 Reading Level) */}
      <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-3">
        <h3 className="text-lg font-semibold text-[#2B2629]">
          {t('map.whatHappensNextTitle')}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-[#F9E8EC]/65 p-4 text-sm text-[#2B2629]">
            {t('map.nextHospital')}
          </div>
          <div className="rounded-2xl bg-[#E8F0E9]/75 p-4 text-sm text-[#2B2629]">
            {t('map.nextPolice')}
          </div>
          <div className="rounded-2xl bg-[#F0EBF8] p-4 text-sm text-[#2B2629]">
            {t('map.nextShelter')}
          </div>
          <div className="rounded-2xl bg-[#FCF8F5] border border-[#2B2629]/10 p-4 text-sm text-[#2B2629]">
            {t('map.nextLegal')}
          </div>
        </div>
      </section>

      {/* Verified Ethiopia Emergency Numbers (Moved inside Safe Place) */}
      <section className="rounded-3xl border border-[#C85A77]/25 bg-white p-5 sm:p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-[#2B2629]">
            {t('private.emergencyCardTitle')}
          </h3>
          <span className="text-xs text-[#6A6066]">{t('sos.verifyNotice')}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {num: '911', labelKey: 'sos.policeLabel' as TranslationKey},
            {num: '991', labelKey: 'sos.addisPoliceLabel' as TranslationKey},
            {num: '907', labelKey: 'sos.ambulanceLabel' as TranslationKey},
            {num: '939', labelKey: 'sos.fireLabel' as TranslationKey},
            {num: '7711', labelKey: 'sos.womenChildLabel' as TranslationKey},
          ].map((item) => (
            <div
              key={item.num}
              className="flex items-center justify-between gap-3 rounded-2xl bg-[#FCF8F5] border border-[#2B2629]/10 p-3.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#2B2629] truncate">{t(item.labelKey)}</p>
                <p className="text-lg font-bold text-[#C85A77] tabular-nums">{item.num}</p>
              </div>
              <a
                href={`tel:${item.num}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#3D6B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#315843] whitespace-nowrap shrink-0"
              >
                <span>{t('sos.callNow')}</span>
              </a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
