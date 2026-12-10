import React, { useEffect, useRef } from 'react'
import { circleMarker, latLngBounds, map, polyline, tileLayer } from 'leaflet'
import 'leaflet/dist/leaflet.css'

export default function RideMap({ point, segments, tiles }) {
  const element = useRef(null)
  useEffect(() => {
    const routeMap = map(element.current,{ scrollWheelZoom:false,attributionControl:false })
    const bounds = latLngBounds([])
    if (tiles) tileLayer(tiles.tileUrl,{ maxZoom:19 }).addTo(routeMap)
    for (const segment of segments || []) {
      const route = polyline(segment,{ color:'#6741a5',weight:5,opacity:.95 }).addTo(routeMap)
      bounds.extend(route.getBounds())
    }
    if (point) {
      circleMarker(point,{ radius:7,color:'#24143f',fillColor:'#e0f478',fillOpacity:1,weight:2 })
        .bindTooltip('Punto de reunión').addTo(routeMap)
      bounds.extend(point)
    }
    routeMap.fitBounds(bounds,{ padding:[30,30],maxZoom:15 })
    return () => routeMap.remove()
  },[point,segments,tiles])
  return <figure className="cycling-map">
    <div ref={element} className="cycling-map-surface" role="region" aria-label="Mapa interactivo del paseo" />
    <figcaption>{point && 'Marcador verde: punto de reunión.'} {tiles?.attribution}</figcaption>
  </figure>
}
