
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  MapPin,
  RefreshCw,
  Map as MapIcon,
  Filter,
  AlertCircle,
} from 'lucide-react'

declare global {
  interface Window {
    google?: any
    initCampusComplaintMaps?: () => void
  }
}

type CampusLocation = {
  campus: string
  place: string
  latitude: number
  longitude: number
}

export type CampusMapComplaint = {
  id: string
  title: string
  description?: string
  category: string
  priority: string
  status: string
  department?: string
  assignedTo?: string | null
  createdAt?: string
  location?: CampusLocation | null
}

type CampusComplaintMapProps = {
  complaints: CampusMapComplaint[]
  onComplaintSelect: (complaint: CampusMapComplaint) => void
}

const STATUS_COLORS: Record<string, string> = {
  Pending: '#DC2626',
  Assigned: '#2563EB',
  'In Progress': '#EA580C',
  Resolved: '#16A34A',
  Closed: '#64748B',
}

const STATUS_LABELS = [
  'Pending',
  'Assigned',
  'In Progress',
  'Resolved',
  'Closed',
]

let mapsPromise: Promise<void> | null = null

function loadGoogleMaps(apiKey: string): Promise<void> {
  if (window.google?.maps?.importLibrary) {
    return Promise.resolve()
  }

  if (mapsPromise) return mapsPromise

  mapsPromise = new Promise((resolve, reject) => {
    const script = document.querySelector(
      'script[data-google-maps="true"]',
    ) as HTMLScriptElement | null

    const handleLoad = () => {
      if (window.google?.maps?.importLibrary) {
        resolve()
      } else {
        mapsPromise = null
        reject(new Error('Google Maps library load nahi ho payi.'))
      }
    }

    if (script) {
      if (window.google?.maps?.importLibrary) {
        resolve()
        return
      }

      script.addEventListener('load', handleLoad, { once: true })
      script.addEventListener(
        'error',
        () => {
          mapsPromise = null
          reject(new Error('Google Maps script load failed.'))
        },
        { once: true },
      )

      return
    }

    const newScript = document.createElement('script')

    window.initCampusComplaintMaps = handleLoad

    newScript.dataset.googleMaps = 'true'
    newScript.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}` +
      '&callback=initCampusComplaintMaps&loading=async&v=weekly'

    newScript.async = true
    newScript.defer = true

    newScript.onerror = () => {
      mapsPromise = null
      reject(new Error('Google Maps load nahi ho paya.'))
    }

    document.head.appendChild(newScript)
  })

  return mapsPromise
}

function getStatusColor(status: string): string {
  return STATUS_COLORS[status] ?? '#64748B'
}

function getValidComplaints(
  complaints: CampusMapComplaint[],
): CampusMapComplaint[] {
  return complaints.filter(item => {
    const location = item.location

    return (
      location != null &&
      typeof location.latitude === 'number' &&
      typeof location.longitude === 'number' &&
      Number.isFinite(location.latitude) &&
      Number.isFinite(location.longitude) &&
      Math.abs(location.latitude) <= 90 &&
      Math.abs(location.longitude) <= 180 &&
      location.campus?.trim().length > 0
    )
  })
}

export default function CampusComplaintMap({
  complaints,
  onComplaintSelect,
}: CampusComplaintMapProps) {
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<any>(null)
  const markersRef = useRef<any[]>([])

  const [mapReady, setMapReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedCampus, setSelectedCampus] = useState('All Campuses')
  const [selectedComplaint, setSelectedComplaint] =
    useState<CampusMapComplaint | null>(null)

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY

  const validComplaints = useMemo(
    () => getValidComplaints(complaints),
    [complaints],
  )

  const campuses = useMemo(() => {
    return [
      'All Campuses',
      ...Array.from(
        new Set(
          validComplaints
            .map(item => item.location?.campus.trim())
            .filter((campus): campus is string => Boolean(campus)),
        ),
      ).sort(),
    ]
  }, [validComplaints])

  const filteredComplaints = useMemo(() => {
    if (selectedCampus === 'All Campuses') {
      return validComplaints
    }

    return validComplaints.filter(
      item => item.location?.campus === selectedCampus,
    )
  }, [validComplaints, selectedCampus])

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {}

    STATUS_LABELS.forEach(status => {
      counts[status] = filteredComplaints.filter(
        item => item.status === status,
      ).length
    })

    return counts
  }, [filteredComplaints])

  // Initialize Google Map only once.
  useEffect(() => {
    let cancelled = false

    async function initializeMap() {
      if (!apiKey) {
        setError('VITE_GOOGLE_MAPS_API_KEY missing hai.')
        setLoading(false)
        return
      }

      try {
        await loadGoogleMaps(apiKey)

        if (cancelled || !mapElementRef.current) return

        const [{ Map }] = await Promise.all([
          window.google.maps.importLibrary('maps'),
          window.google.maps.importLibrary('marker'),
        ])

        if (cancelled || !mapElementRef.current) return

        const map = new Map(mapElementRef.current, {
          center: {
            lat: 20.3058,
            lng: 85.8164,
          },
          zoom: 15,
          mapId: 'DEMO_MAP_ID',
          mapTypeId: 'roadmap',
          streetViewControl: false,
          fullscreenControl: true,
          mapTypeControl: true,
          zoomControl: true,
          gestureHandling: 'greedy',
        })

        mapRef.current = map

        setMapReady(true)
        setLoading(false)
        setError('')
      } catch (err) {
        if (cancelled) return

        setError(
          err instanceof Error
            ? err.message
            : 'Map initialize nahi ho paya.',
        )
        setLoading(false)
      }
    }

    initializeMap()

    return () => {
      cancelled = true

      markersRef.current.forEach(marker => {
        marker.map = null
      })

      markersRef.current = []
      mapRef.current = null
    }
  }, [apiKey])

  // Update markers whenever campus filter or complaints change.
  useEffect(() => {
    if (!mapReady || !mapRef.current) return

    let cancelled = false

    async function updateMarkers() {
      try {
        const { AdvancedMarkerElement, PinElement } =
          await window.google.maps.importLibrary('marker')

        if (cancelled || !mapRef.current) return

        markersRef.current.forEach(marker => {
          marker.map = null
        })

        markersRef.current = []

        const bounds = new window.google.maps.LatLngBounds()

        filteredComplaints.forEach(complaint => {
          const location = complaint.location

          if (!location) return

          const position = {
            lat: location.latitude,
            lng: location.longitude,
          }

          const color = getStatusColor(complaint.status)

          const pin = new PinElement({
            background: color,
            borderColor: '#FFFFFF',
            glyphColor: '#FFFFFF',
            scale: 1.2,
          })

          const marker = new AdvancedMarkerElement({
            map: mapRef.current,
            position,
            title: `${complaint.title} - ${complaint.status}`,
            content: pin.element,
          })

          marker.addListener('click', () => {
            setSelectedComplaint(complaint)
          })

          markersRef.current.push(marker)
          bounds.extend(position)
        })

        if (filteredComplaints.length > 0) {
          mapRef.current.fitBounds(bounds)

          if (filteredComplaints.length === 1) {
            mapRef.current.setZoom(17)
          }
        } else {
          mapRef.current.setCenter({
            lat: 20.3058,
            lng: 85.8164,
          })
          mapRef.current.setZoom(15)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Complaint markers load nahi ho paye.',
          )
        }
      }
    }

    updateMarkers()

    return () => {
      cancelled = true
    }
  }, [mapReady, filteredComplaints])

  useEffect(() => {
    if (
      selectedComplaint &&
      !filteredComplaints.some(item => item.id === selectedComplaint.id)
    ) {
      setSelectedComplaint(null)
    }
  }, [filteredComplaints, selectedComplaint])

  function refreshMap() {
    if (!mapRef.current || filteredComplaints.length === 0) return

    const bounds = new window.google.maps.LatLngBounds()

    filteredComplaints.forEach(complaint => {
      if (!complaint.location) return

      bounds.extend({
        lat: complaint.location.latitude,
        lng: complaint.location.longitude,
      })
    })

    mapRef.current.fitBounds(bounds)

    if (filteredComplaints.length === 1) {
      mapRef.current.setZoom(17)
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">

        <div>
          <div className="flex items-center gap-2">
            <MapIcon size={21} className="text-blue-700" />

            <h2 className="text-lg font-black text-[#172b50]">
              Campus Complaint Map
            </h2>
          </div>

          <p className="mt-1 text-xs text-slate-500">
            View and track complaints across campus locations.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshMap}
          disabled={!mapReady || filteredComplaints.length === 0}
          className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={14} />
          Refresh Map
        </button>

      </div>

      {/* Campus Filter */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50 p-4">

        <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
          <Filter size={16} />
          Campus Filter
        </div>

        <select
          value={selectedCampus}
          onChange={event => {
            setSelectedCampus(event.target.value)
            setSelectedComplaint(null)
          }}
          className="min-w-[190px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-blue-500"
        >
          {campuses.map(campus => (
            <option key={campus} value={campus}>
              {campus}
            </option>
          ))}
        </select>

        <span className="text-xs text-slate-500">
          {filteredComplaints.length} complaints displayed
        </span>

      </div>

      {/* Status Summary */}
      <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">

        {STATUS_LABELS.map(status => (
          <div
            key={status}
            className="rounded-xl border border-slate-100 bg-slate-50 p-3"
          >
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: getStatusColor(status) }}
              />

              <span className="text-xs font-semibold text-slate-600">
                {status}
              </span>
            </div>

            <p className="mt-2 text-xl font-black text-[#172b50]">
              {statusCounts[status]}
            </p>
          </div>
        ))}

      </div>

      {/* Map */}
      <div className="relative z-0 h-[420px] w-full bg-slate-100">

        <div
          ref={mapElementRef}
          className="h-full w-full"
        />

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100">
            <div className="text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />

              <p className="mt-3 text-sm font-semibold text-slate-600">
                Loading campus complaint map...
              </p>
            </div>
          </div>
        )}

        {error && !loading && (
          <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center gap-2 rounded-xl border border-red-200 bg-white p-3 shadow-lg">
            <AlertCircle size={17} className="shrink-0 text-red-600" />

            <p className="text-xs font-semibold text-red-700">
              {error}
            </p>
          </div>
        )}

        {mapReady && filteredComplaints.length === 0 && (
          <div className="absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-center shadow-lg">
            <p className="text-xs font-bold text-slate-700">
              No complaints with valid locations found.
            </p>
          </div>
        )}

      </div>

      {/* Map Legend */}
      <div className="flex flex-wrap gap-x-5 gap-y-3 border-b border-slate-100 p-4">

        {STATUS_LABELS.map(status => (
          <div key={status} className="flex items-center gap-2">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: getStatusColor(status) }}
            />

            <span className="text-xs font-semibold text-slate-600">
              {status}
            </span>
          </div>
        ))}

      </div>

      {/* Selected Complaint */}
      {selectedComplaint && (
        <div className="m-4 rounded-xl border border-blue-200 bg-blue-50 p-4">

          <div className="flex items-start justify-between gap-3">

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">

                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: getStatusColor(
                      selectedComplaint.status,
                    ),
                  }}
                />

                <span className="text-xs font-bold text-slate-600">
                  {selectedComplaint.status}
                </span>

              </div>

              <h3 className="mt-2 font-black text-[#172b50]">
                {selectedComplaint.title}
              </h3>

              <p className="mt-1 text-xs text-slate-500">
                Complaint ID: {selectedComplaint.id}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSelectedComplaint(null)}
              className="rounded-lg px-2 py-1 text-sm font-bold text-slate-500 hover:bg-white"
              aria-label="Close complaint details"
            >
              ✕
            </button>

          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">

            <div>
              <p className="text-xs text-slate-500">Category</p>
              <p className="mt-1 text-sm font-bold text-slate-800">
                {selectedComplaint.category}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">Priority</p>
              <p className="mt-1 text-sm font-bold text-slate-800">
                {selectedComplaint.priority}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">Campus</p>
              <p className="mt-1 text-sm font-bold text-slate-800">
                {selectedComplaint.location?.campus}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">Location</p>
              <p className="mt-1 text-sm font-bold text-slate-800">
                {selectedComplaint.location?.place}
              </p>
            </div>

          </div>

          <button
            type="button"
            onClick={() => onComplaintSelect(selectedComplaint)}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#172b50] px-4 py-3 text-sm font-bold text-white hover:bg-blue-900"
          >
            <MapPin size={16} />
            View Full Complaint Details
          </button>

        </div>
      )}

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">

        <p className="text-xs text-slate-500">
          Showing {filteredComplaints.length} of {complaints.length} complaints.
        </p>

        <p className="text-xs text-slate-400">
          Only complaints with valid GPS coordinates appear on the map.
        </p>

      </div>

    </section>
  )
}
