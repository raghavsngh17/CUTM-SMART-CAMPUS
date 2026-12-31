
import { useEffect, useRef, useState } from 'react'
import { MapPin, Navigation, Route, Car, Footprints } from 'lucide-react'

declare global {
  interface Window {
    google?: any
    initComplaintRouteMaps?: () => void
  }
}

type TravelMode = 'DRIVING' | 'WALKING'

type ComplaintRouteMapProps = {
  latitude: number
  longitude: number
  place?: string
  campus?: string
}

let mapsPromise: Promise<void> | null = null

function loadMaps(apiKey: string): Promise<void> {
  if (window.google?.maps?.importLibrary) {
    return Promise.resolve()
  }

  if (mapsPromise) return mapsPromise

  mapsPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector(
      'script[data-google-maps="true"]',
    ) as HTMLScriptElement | null

    if (existingScript) {
      const checkLoaded = () => {
        if (window.google?.maps?.importLibrary) {
          resolve()
        } else {
          mapsPromise = null
          reject(new Error('Google Maps load nahi ho paya.'))
        }
      }

      existingScript.addEventListener('load', checkLoaded, { once: true })
      existingScript.addEventListener(
        'error',
        () => {
          mapsPromise = null
          reject(new Error('Google Maps script load failed.'))
        },
        { once: true },
      )

      return
    }

    const script = document.createElement('script')

    window.initComplaintRouteMaps = () => {
      if (window.google?.maps?.importLibrary) {
        resolve()
      } else {
        mapsPromise = null
        reject(new Error('Google Maps library available nahi hai.'))
      }
    }

    script.dataset.googleMaps = 'true'
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}` +
      '&callback=initComplaintRouteMaps&loading=async&v=weekly'

    script.async = true
    script.defer = true

    script.onerror = () => {
      mapsPromise = null
      reject(new Error('Google Maps load nahi ho paya.'))
    }

    document.head.appendChild(script)
  })

  return mapsPromise
}

function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`
  }

  return `${(meters / 1000).toFixed(1)} km`
}

function formatDuration(milliseconds: number): string {
  const minutes = Math.max(1, Math.round(milliseconds / 60000))

  if (minutes < 60) {
    return `${minutes} min`
  }

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60

  return remainingMinutes
    ? `${hours} hr ${remainingMinutes} min`
    : `${hours} hr`
}

export default function ComplaintRouteMap({
  latitude,
  longitude,
  place = 'Complaint Location',
  campus = '',
}: ComplaintRouteMapProps) {
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<any>(null)
  const destinationMarkerRef = useRef<any>(null)
  const originMarkerRef = useRef<any>(null)
  const polylinesRef = useRef<any[]>([])

  const [mapReady, setMapReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [routeLoading, setRouteLoading] = useState(false)
  const [error, setError] = useState('')
  const [routeInfo, setRouteInfo] = useState<{
    distance: string
    duration: string
  } | null>(null)
  const [travelMode, setTravelMode] = useState<TravelMode>('DRIVING')

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY

  useEffect(() => {
    let cancelled = false

    async function initialize() {
      if (!apiKey) {
        setError('Google Maps API key missing hai.')
        setLoading(false)
        return
      }

      try {
        await loadMaps(apiKey)

        if (cancelled || !mapElementRef.current) return

        const google = window.google

        const [{ Map }, { AdvancedMarkerElement }] = await Promise.all([
          google.maps.importLibrary('maps'),
          google.maps.importLibrary('marker'),
        ])

        if (cancelled || !mapElementRef.current) return

        const destination = {
          lat: latitude,
          lng: longitude,
        }

        const map = new Map(mapElementRef.current, {
          center: destination,
          zoom: 17,
          mapId: 'DEMO_MAP_ID',
          mapTypeId: 'roadmap',
          streetViewControl: false,
          fullscreenControl: true,
          mapTypeControl: true,
          zoomControl: true,
          gestureHandling: 'greedy',
        })

        mapRef.current = map

        destinationMarkerRef.current = new AdvancedMarkerElement({
          map,
          position: destination,
          title: place,
        })

        setMapReady(true)
        setLoading(false)
        setError('')
      } catch (err) {
        if (cancelled) return

        setError(
          err instanceof Error
            ? err.message
            : 'Map load nahi ho paya.',
        )
        setLoading(false)
      }
    }

    initialize()

    return () => {
      cancelled = true

      if (destinationMarkerRef.current) {
        destinationMarkerRef.current.map = null
      }

      if (originMarkerRef.current) {
        originMarkerRef.current.map = null
      }

      polylinesRef.current.forEach(polyline => {
        polyline.setMap(null)
      })

      mapRef.current = null
      destinationMarkerRef.current = null
      originMarkerRef.current = null
      polylinesRef.current = []
    }
  }, [apiKey, latitude, longitude, place])

  function clearRoute() {
    polylinesRef.current.forEach(polyline => {
      polyline.setMap(null)
    })

    polylinesRef.current = []

    if (originMarkerRef.current) {
      originMarkerRef.current.map = null
      originMarkerRef.current = null
    }

    setRouteInfo(null)
    setError('')
  }

  async function getDirections() {
    if (!mapReady || !mapRef.current) {
      setError('Map abhi ready nahi hai. Thodi der baad try karein.')
      return
    }

    if (!navigator.geolocation) {
      setError('Aapke browser mein location support available nahi hai.')
      return
    }

    setRouteLoading(true)
    setError('')
    clearRoute()

    navigator.geolocation.getCurrentPosition(
      async position => {
        try {
          const google = window.google

          const { Route: GoogleRoute } =
            await google.maps.importLibrary('routes')

          const { AdvancedMarkerElement } =
            await google.maps.importLibrary('marker')

          const origin = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          }

          const destination = {
            lat: latitude,
            lng: longitude,
          }

          const response = await GoogleRoute.computeRoutes({
            origin,
            destination,
            travelMode,
            fields: [
              'path',
              'distanceMeters',
              'durationMillis',
              'viewport',
            ],
          })

          const route = response.routes?.[0]

          if (!route) {
            throw new Error(
              'Is travel mode ke liye koi route nahi mila. Dusra mode try karein.',
            )
          }

          const polylines = route.createPolylines()

          polylines.forEach((polyline: any) => {
            polyline.setMap(mapRef.current)
          })

          polylinesRef.current = polylines

          originMarkerRef.current = new AdvancedMarkerElement({
            map: mapRef.current,
            position: origin,
            title: 'Your Current Location',
          })

          destinationMarkerRef.current =
            new AdvancedMarkerElement({
              map: mapRef.current,
              position: destination,
              title: place,
            })

          if (route.viewport) {
            mapRef.current.fitBounds(route.viewport)
          }

          setRouteInfo({
            distance: formatDistance(route.distanceMeters ?? 0),
            duration: formatDuration(route.durationMillis ?? 0),
          })
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Route calculate nahi ho paya. API settings check karein.',
          )
        } finally {
          setRouteLoading(false)
        }
      },
      geoError => {
        setRouteLoading(false)

        if (geoError.code === geoError.PERMISSION_DENIED) {
          setError(
            'Location permission deny ho gayi. Browser settings mein location permission allow karke dobara try karein.',
          )
        } else if (geoError.code === geoError.TIMEOUT) {
          setError('Current location detect karne mein timeout hua.')
        } else {
          setError('Current location detect nahi ho payi.')
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      },
    )
  }

  return (
    <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b p-4">
        <div className="flex items-center gap-2">
          <MapPin size={20} className="text-blue-700" />

          <h3 className="font-black text-[#172b50]">
            Complaint Location
          </h3>
        </div>

        <p className="mt-1 text-xs text-slate-500">
          {campus ? `${campus} · ` : ''}
          {place}
        </p>

        <p className="mt-1 text-xs text-slate-400">
          {latitude.toFixed(6)}, {longitude.toFixed(6)}
        </p>
      </div>

      <div className="relative z-0 h-[380px] w-full">
        <div ref={mapElementRef} className="h-full w-full" />

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100">
            <p className="text-sm font-semibold text-slate-600">
              Loading location map...
            </p>
          </div>
        )}

        {error && !loading && (
          <div className="absolute bottom-3 left-3 right-3 z-10 rounded-xl border border-red-200 bg-white p-3 shadow-lg">
            <p className="text-xs font-semibold text-red-700">
              {error}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setTravelMode('DRIVING')
              clearRoute()
            }}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold ${
              travelMode === 'DRIVING'
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Car size={16} />
            Driving
          </button>

          <button
            type="button"
            onClick={() => {
              setTravelMode('WALKING')
              clearRoute()
            }}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold ${
              travelMode === 'WALKING'
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Footprints size={16} />
            Walking
          </button>
        </div>

        <button
          type="button"
          onClick={getDirections}
          disabled={!mapReady || routeLoading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#172b50] px-4 py-3 text-sm font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {routeLoading ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Finding your route...
            </>
          ) : (
            <>
              <Navigation size={17} />
              Get Directions from My Current Location
            </>
          )}
        </button>

        {routeInfo && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-center gap-2 text-emerald-800">
              <Route size={18} />
              <p className="text-sm font-black">Route Found</p>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-emerald-700">Distance</p>
                <p className="text-lg font-black text-emerald-900">
                  {routeInfo.distance}
                </p>
              </div>

              <div>
                <p className="text-xs text-emerald-700">
                  Estimated time
                </p>
                <p className="text-lg font-black text-emerald-900">
                  {routeInfo.duration}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={clearRoute}
              className="mt-3 text-xs font-bold text-emerald-800 underline"
            >
              Clear route
            </button>
          </div>
        )}

        <p className="text-xs leading-5 text-slate-400">
          Your browser will ask for location permission. Your current
          location is used only to calculate the route to this complaint.
        </p>
      </div>
    </section>
  )
}
