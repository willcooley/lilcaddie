import type {StateView} from './api.js';

type Asked = Pick<StateView, 'waiting' | 'requests' | 'mapProposals'>;

export function lessonsIn(state: Pick<StateView, 'requests'>): number {
  return state.requests.filter(request => request.kind === 'lesson').length;
}

/** The requests answered one by one: a drafted lesson is not, since one page settles them all. */
export function requestsAlone(
  state: Pick<StateView, 'requests'>
): StateView['requests'] {
  return state.requests.filter(request => request.kind !== 'lesson');
}

/** How many things agents and lilcaddie ask of a person. The lessons are one thing, and so are the texts for the map. */
export function askedOf(state: Asked): number {
  return (
    state.waiting.length +
    requestsAlone(state).length +
    (lessonsIn(state) > 0 ? 1 : 0) +
    (state.mapProposals > 0 ? 1 : 0)
  );
}
