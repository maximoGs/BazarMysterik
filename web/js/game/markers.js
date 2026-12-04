import { el } from '../dom.js';
import { currentObjective, missionStatus } from './objective.js';

function pinIcon(venue, { mission, objective }) {
  const node = el(
    'div',
    { class: `pin cat-${venue.category}${objective ? ' is-objective' : ''}${mission ? ' has-mission' : ''}` },
    el('span', { class: 'pin-dot' }),
    mission ? el('span', { class: 'pin-bang', text: '!' }) : null,
  );
  return L.divIcon({ html: node, className: 'pin-wrap', iconSize: [34, 34], iconAnchor: [17, 17] });
}

/**
 * Una marca por lugar, con el color de su categoría. `update(player)` resalta los lugares con misión disponible
 * y el del objetivo en curso (dorado, con un círculo del radio si el objetivo es de llegada o de espera).
 */
export function createMarkers(map, catalog, onVenueTap) {
  const pins = new Map();
  let circle = null;

  for (const venue of catalog.venues) {
    const marker = L.marker([venue.location.lat, venue.location.lng], {
      icon: pinIcon(venue, {}),
      title: venue.name,
      alt: venue.name,
      riseOnHover: true,
    }).addTo(map);
    marker.bindTooltip(el('span', { text: venue.name }), { direction: 'top', offset: [0, -16], className: 'venue-tip' });
    marker.on('click', () => onVenueTap(venue));
    pins.set(venue.id, { venue, marker, signature: '' });
  }

  function update(player) {
    const target = currentObjective(player, catalog);
    const withMission = new Set(
      catalog.missions.filter((mission) => missionStatus(player, mission.id) === 'available').map((mission) => mission.venueId),
    );
    for (const [venueId, pin] of pins) {
      const flags = { objective: target?.venue?.id === venueId, mission: withMission.has(venueId) };
      const signature = `${flags.objective}|${flags.mission}`;
      if (signature === pin.signature) continue;
      pin.signature = signature;
      pin.marker.setIcon(pinIcon(pin.venue, flags));
      pin.marker.setZIndexOffset(flags.objective ? 500 : 0);
    }

    const zone = target && (target.objective.kind === 'arrive' || target.objective.kind === 'wait') ? target.objective : null;
    if (!zone) {
      circle?.remove();
      circle = null;
      return;
    }
    const center = [zone.location.lat, zone.location.lng];
    if (circle) {
      circle.setLatLng(center);
      circle.setRadius(zone.radiusM);
    } else {
      circle = L.circle(center, {
        radius: zone.radiusM,
        color: '#f2c744',
        weight: 2,
        dashArray: '6 6',
        fillColor: '#f2c744',
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(map);
    }
  }

  return { update };
}
