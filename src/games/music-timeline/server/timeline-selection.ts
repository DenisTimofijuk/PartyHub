import type { Recording } from './timeline-content.js';

// One bounded history per room, keyed by stable recording ID; it survives replay, not teardown.
// Every represented year remains selectable; a recent-only year gets a lower, never zero weight.
export function createTimelineSelection(random: () => number) {
  const last = new Map<string, number>();
  let sequence = 0;
  return (deck: Recording[], cooldown: number): Recording => {
    const years = new Map<number, Recording[]>();
    for (const track of deck) {
      const group = years.get(track.year) ?? [];
      group.push(track); years.set(track.year, group);
    }
    const recent = (track: Recording) => sequence - (last.get(track.id) ?? -Infinity) < cooldown;
    const groups = [...years.values()].map(tracks => {
      const fresh = tracks.filter(track => !recent(track));
      return { tracks, fresh, weight: fresh.length ? 1 : .15 };
    });
    let cursor = random() * groups.reduce((sum, group) => sum + group.weight, 0);
    const group = groups.find(group => (cursor -= group.weight) < 0) ?? groups.at(-1)!;
    const unseen = group.fresh.filter(track => !last.has(track.id));
    const oldest = Math.min(...group.tracks.map(track => last.get(track.id) ?? -Infinity));
    const candidates = unseen.length ? unseen : group.fresh.length ? group.fresh : group.tracks.filter(track => last.get(track.id) === oldest);
    const track = candidates[Math.floor(random() * candidates.length)];
    last.set(track.id, ++sequence);
    deck.splice(deck.indexOf(track), 1);
    return track;
  };
}
