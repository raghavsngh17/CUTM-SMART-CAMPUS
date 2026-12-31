
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Search,
  MapPin,
  Map as MapIcon,
  ExternalLink,
} from 'lucide-react'

declare global {
  interface Window {
    google?: any
    initCutmGoogleMaps?: () => void
  }
}

export type CampusLocation = {
  campus: string
  place: string
  latitude: number
  longitude: number
}

type Campus = {
  name: string
  address: string
  center: [number, number]
}

const campuses: Campus[] = [
  {
    name: 'Paralakhemundi',
    address: 'Alluri Nagar, R. Sitapur, Gajapati, Odisha',
    center: [18.806853, 84.139883],
  },
  {
    name: 'Bhubaneswar',
    address: 'Ramchandrapur, Jatni, Khurda, Odisha',
    center: [20.1595, 85.7045],
  },
  {
    name: 'Balangir',
    address: 'Behind BSNL Office, IDCO Land, Rajib Nagar, Balangir',
    center: [20.681579, 83.475931],
  },
  {
    name: 'Rayagada',
    address: 'IDCO Industrial Area, Pitamahal, Rayagada, Odisha',
    center: [19.1715, 83.4165],
  },
  {
    name: 'Balasore',
    address: 'Paikasta, Gopalpur, Balasore, Odisha',
    center: [21.4935, 86.9335],
  },
  {
    name: 'Chatrapur',
    address: 'Sriramchandrapur, Banabulapalli, Ganjam, Odisha',
    center: [19.3535, 84.9865],
  },
  {
    name: 'Vizianagaram',
    address: 'Tekkali Village, Nelimarla Mandal, Vizianagaram, Andhra Pradesh',
    center: [18.1894, 83.3928],
  },
]

const facilityTypes = [
  'Academic Building',
  'Classroom',
  'Computer Lab',
  'Science Lab',
  'Library',
  'Administrative Office',
  'Boys Hostel',
  'Girls Hostel',
  'Staff Quarter',
  'Canteen / Mess',
  'Auditorium',
  'Student Activity Centre',
  'Workshop',
  'Playground',
  'Parking',
  'Washroom',
  'Water Facility',
  'Electricity / Power',
  'Road / Pathway',
  'Other',
]

let googleMapsPromise: Promise<void> | null = null

function loadGoogleMaps(apiKey: string): Promise<void> {
  if (window.google?.maps?.Map) {
    return Promise.resolve()
  }

  if (googleMapsPromise) return googleMapsPromise

  googleMapsPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector(
      'script[data-google-maps="true"]',
    ) as HTMLScriptElement | null

    if (existingScript) {
      existingScript.remove()
    }

    const script = document.createElement('script')

    window.initCutmGoogleMaps = () => {
      if (window.google?.maps?.Map) {
        resolve()
      } else {
        googleMapsPromise = null
        reject(new Error('Google Maps API is unavailable.'))
      }
    }

    script.dataset.googleMaps = 'true'
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}` +
      '&callback=initCutmGoogleMaps&loading=async&v=weekly'

    script.async = true
    script.defer = true

    script.onerror = () => {
      googleMapsPromise = null
      delete window.initCutmGoogleMaps
      reject(new Error('Google Maps script could not be loaded.'))
    }

    document.head.appendChild(script)
  })

  return googleMapsPromise
}

export default function CampusMap({
  onLocationSelect,
  initialCampus = 'Paralakhemundi',
}: {
  onLocationSelect: (location: CampusLocation | null) => void
  initialCampus?: string
}) {
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<any>(null)
  const markerRef = useRef<any>(null)
  const clickListenerRef = useRef<any>(null)

  const campusRef = useRef<Campus>(campuses[0])
  const facilityRef = useRef('')
  const callbackRef = useRef(onLocationSelect)

  const [campusName, setCampusName] = useState(initialCampus)
  const [facility, setFacility] = useState('')
  const [search, setSearch] = useState('')
  const [selectedPoint, setSelectedPoint] =
    useState<[number, number] | null>(null)

  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [mapLoading, setMapLoading] = useState(true)

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY

  const campus =
    campuses.find(item => item.name === campusName) ?? campuses[0]

  const filteredFacilities = useMemo(
    () =>
      facilityTypes.filter(item =>
        item.toLowerCase().includes(search.toLowerCase()),
      ),
    [search],
  )

  useEffect(() => {
    callbackRef.current = onLocationSelect
  }, [onLocationSelect])

  useEffect(() => {
    campusRef.current = campus
  }, [campus])

  useEffect(() => {
    facilityRef.current = facility
  }, [facility])

  useEffect(() => {
    let cancelled = false

    async function initializeMap() {
      if (!apiKey) {
        setMapError(
          'Google Maps API key missing. Check frontend/.env.local.',
        )
        setMapLoading(false)
        return
      }

      try {
        await loadGoogleMaps(apiKey)

        if (cancelled || !mapElementRef.current) return

        const google = window.google

        const map = new google.maps.Map(mapElementRef.current, {
          center: {
            lat: campusRef.current.center[0],
            lng: campusRef.current.center[1],
          },
          zoom: 19,
          minZoom: 15,
          maxZoom: 22,
          mapTypeId: 'roadmap',
          clickableIcons: true,
          gestureHandling: 'greedy',
          streetViewControl: false,
          fullscreenControl: true,
          mapTypeControl: true,
          zoomControl: true,
          styles: [
            {
              featureType: 'poi',
              elementType: 'labels',
              stylers: [{ visibility: 'on' }],
            },
            {
              featureType: 'poi',
              elementType: 'geometry',
              stylers: [{ visibility: 'on' }],
            },
            {
              featureType: 'transit',
              elementType: 'labels',
              stylers: [{ visibility: 'on' }],
            },
            {
              featureType: 'building',
              elementType: 'geometry',
              stylers: [{ visibility: 'on' }],
            },
          ],
        })

        mapRef.current = map

        clickListenerRef.current = map.addListener(
          'click',
          (event: any) => {
            if (!event.latLng) return

            const lat = event.latLng.lat()
            const lng = event.latLng.lng()

            const point: [number, number] = [lat, lng]

            setSelectedPoint(point)

            if (markerRef.current) {
              markerRef.current.setMap(null)
            }

            markerRef.current = new google.maps.Marker({
              position: { lat, lng },
              map,
              title: facilityRef.current || 'Complaint location',
            })

            callbackRef.current({
              campus: campusRef.current.name,
              place: facilityRef.current || 'Map location',
              latitude: lat,
              longitude: lng,
            })
          },
        )

        setMapReady(true)
        setMapLoading(false)
        setMapError('')
      } catch (error) {
        if (cancelled) return

        console.error('Google Maps loading error:', error)

        setMapError(
          error instanceof Error
            ? error.message
            : 'Google Maps load nahi hua.',
        )

        setMapLoading(false)
      }
    }

    initializeMap()

    return () => {
      cancelled = true

      if (clickListenerRef.current) {
        window.google?.maps?.event?.removeListener(
          clickListenerRef.current,
        )
      }

      if (markerRef.current) {
        markerRef.current.setMap(null)
      }

      mapRef.current = null
      clickListenerRef.current = null
      markerRef.current = null
    }
  }, [apiKey])

  useEffect(() => {
    if (!mapReady || !mapRef.current) return

    mapRef.current.panTo({
      lat: campus.center[0],
      lng: campus.center[1],
    })

    mapRef.current.setZoom(19)
  }, [campus, mapReady])

  function changeCampus(name: string) {
    const nextCampus =
      campuses.find(item => item.name === name) ?? campuses[0]

    setCampusName(nextCampus.name)
    campusRef.current = nextCampus

    setFacility('')
    facilityRef.current = ''

    setSelectedPoint(null)
    setSearch('')

    if (markerRef.current) {
      markerRef.current.setMap(null)
      markerRef.current = null
    }

    onLocationSelect(null)
  }

  function changeFacility(value: string) {
    setFacility(value)
    facilityRef.current = value

    if (selectedPoint) {
      onLocationSelect({
        campus: campusName,
        place: value || 'Map location',
        latitude: selectedPoint[0],
        longitude: selectedPoint[1],
      })

      if (markerRef.current) {
        markerRef.current.setTitle(value || 'Complaint location')
      }
    }
  }

  function removeSelectedLocation() {
    setSelectedPoint(null)

    if (markerRef.current) {
      markerRef.current.setMap(null)
      markerRef.current = null
    }

    onLocationSelect(null)
  }

  const googleMapsUrl =
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `Centurion University ${campus.name} Campus ${campus.address}`,
    )}`

  return (
    <section className="mt-5 overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="border-b p-5">
        <div className="flex items-center gap-2">
          <MapPin className="text-blue-700" size={21} />

          <h3 className="font-black text-[#172b50]">
            Select Complaint Location
          </h3>
        </div>

        <p className="mt-1 text-xs text-slate-500">
          Select your CUTM campus and facility, then click the issue
          location on the campus map.
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="text-sm font-bold">
            CUTM Campus

            <select
              value={campusName}
              onChange={e => changeCampus(e.target.value)}
              className="mt-2 w-full rounded-xl border px-3 py-3 text-sm"
            >
              {campuses.map(item => (
                <option key={item.name} value={item.name}>
                  {item.name}
                  {item.name === 'Paralakhemundi' ? ' (Default)' : ''}
                </option>
              ))}
            </select>

            <span className="mt-1 block text-xs font-normal text-slate-500">
              {campus.address}
            </span>
          </label>

          <label className="text-sm font-bold">
            Building / Facility Type

            <select
              value={facility}
              onChange={e => changeFacility(e.target.value)}
              className="mt-2 w-full rounded-xl border px-3 py-3 text-sm"
            >
              <option value="">Select facility type</option>

              {facilityTypes.map(item => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="relative mt-4">
          <Search
            size={17}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />

          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search facility types..."
            className="w-full rounded-xl border py-3 pl-10 pr-3 text-sm outline-none focus:border-blue-500"
          />
        </div>

        {search && (
          <div className="mt-2 max-h-36 overflow-y-auto rounded-xl border">
            {filteredFacilities.length > 0 ? (
              filteredFacilities.map(item => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    changeFacility(item)
                    setSearch('')
                  }}
                  className="block w-full border-b px-4 py-2.5 text-left text-sm hover:bg-blue-50"
                >
                  {item}
                </button>
              ))
            ) : (
              <p className="p-3 text-sm text-slate-500">
                No matching facility type.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 p-3">
        <span className="text-xs font-bold text-slate-600">
          {campusName} Campus Map
        </span>

        <div className="flex items-center gap-2">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
          >
            Open Google Maps <ExternalLink size={13} />
          </a>

          <span className="flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-600">
            <MapIcon size={14} />
            Campus Map
          </span>
        </div>
      </div>

      <div className="relative z-0 h-[520px] w-full">
        <div ref={mapElementRef} className="h-full w-full" />

        {mapLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100">
            <p className="text-sm font-semibold text-slate-600">
              Loading Campus Map...
            </p>
          </div>
        )}

        {mapError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-white p-6">
            <div className="max-w-md text-center">
              <MapPin className="mx-auto mb-3 text-red-600" size={32} />

              <p className="text-sm font-bold text-red-700">
                Google Maps Error
              </p>

              <p className="mt-2 text-xs text-slate-600">
                {mapError}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="p-4">
        {selectedPoint ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-bold text-emerald-800">
              <MapPin size={16} className="mr-1 inline" />
              Location selected
            </p>

            <p className="mt-2 text-xs text-emerald-700">
              {campusName} · {facility || 'Map location'}
            </p>

            <p className="mt-1 text-xs text-emerald-700">
              Latitude: {selectedPoint[0].toFixed(6)}
              <br />
              Longitude: {selectedPoint[1].toFixed(6)}
            </p>

            <button
              type="button"
              onClick={removeSelectedLocation}
              className="mt-3 text-xs font-bold text-red-700 underline"
            >
              Remove selected location
            </button>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            Click on the campus map to drop a pin at the issue location.
          </p>
        )}

        <p className="mt-3 text-xs leading-5 text-slate-400">
          Building names, labels and outlines depend on Google's available
          map data for each campus. Zoom in to see more available details.
        </p>
      </div>
    </section>
  )
}
