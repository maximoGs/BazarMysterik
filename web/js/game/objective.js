/** Resuelve el objetivo en curso de la misión activa contra el catálogo. Solo lee datos: no decide nada. */

export function findMission(catalog, missionId) {
  return catalog.missions.find((mission) => mission.id === missionId) ?? null;
}

export function findVenue(catalog, venueId) {
  return catalog.venues.find((venue) => venue.id === venueId) ?? null;
}

/** @returns {{mission, objective, venue, location, active}|null} */
export function currentObjective(player, catalog) {
  const active = player.missions.active;
  if (!active) return null;
  const mission = findMission(catalog, active.missionId);
  const objective = mission?.objectives[active.objectiveIndex];
  if (!mission || !objective) return null;
  let venueId = objective.venueId;
  if (objective.kind === 'purchase') venueId = catalog.items.find((item) => item.id === objective.itemId)?.venueId;
  if (objective.kind === 'reserve_seats') venueId = catalog.sessions.find((s) => s.id === objective.sessionId)?.venueId;
  const venue = findVenue(catalog, venueId);
  const location = objective.location ?? venue?.location ?? null;
  return { mission, objective, venue, location, active };
}

/** 'available' | 'locked' | 'active' | 'completed', según lo que informa la vista del jugador. */
export function missionStatus(player, missionId) {
  if (player.missions.completed.includes(missionId)) return 'completed';
  if (player.missions.active?.missionId === missionId) return 'active';
  if (player.lockedMissionIds.includes(missionId)) return 'locked';
  return 'available';
}
