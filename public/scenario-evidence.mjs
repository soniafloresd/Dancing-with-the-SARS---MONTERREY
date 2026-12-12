import { safeUrl } from './aqua-data.mjs';
import { projectStorage } from './aqua-forecast.mjs';

// Persistence uses only observations. The main storage card can show a more
// recent official estimate, so it cannot supply the scenario's citation.
export function scenarioEvidence(storage, areaId, radarDate) {
  const p = projectStorage(storage.observations, {
    reservoirId: areaId,
    forecastOrigin: radarDate,
    horizon: 30,
    scenario: 'persistence',
  });
  if (!p.forecastOrigin) throw Error('Invalid scenario date');
  let input = null,
    source = null;
  if (p.storageDate) {
    const matches = storage.observations.filter(
      (r) =>
        r.areaId === areaId &&
        r.date === p.storageDate &&
        r.variable === 'storage' &&
        r.unit === 'hm3' &&
        r.quality === 'observed',
    );
    if (matches.length !== 1 || matches[0].value !== p.baselineStorage) {
      throw Error('Ambiguous scenario input');
    }
    input = matches[0];
    source = storage.sources.find((s) => s.id === input.sourceId);
    if (!source?.url || !safeUrl(source.url)) throw Error('Missing scenario source');
  }
  return {
    areaId,
    scenario: p.scenario,
    horizonDays: p.horizon,
    forecastOrigin: p.forecastOrigin,
    targetDate: p.targetDate,
    projectedStorage: p.projectedStorage,
    unit: 'hm3',
    quality: input ? 'hypothetical' : 'unavailable',
    input,
    source,
    // projectStorage orders a month by its final day. Earlier measurement
    // dates within the month would make the record older at the origin.
    inputAgeDays: p.inputAgeDays,
    inputAgeBasis: !input ? null : p.storageGranularity === 'month' ? 'minimum' : 'calendar_day',
  };
}
