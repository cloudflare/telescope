import { getContext, setContext, untrack } from 'svelte';

export const WAIT_FOR_DATA = 'wait while data is updated';
const REQUEST_ACTIVITY = Symbol('request-activity');
export function createRequestActivity(navigating: () => boolean = () => false, onActivityChange?: (busy: boolean) => void) {
  let requests = $state(0);
  return {
    get busy() { return requests > 0 || navigating(); },
    get retrieving() { return requests > 0; },
    begin(signal?: AbortSignal) {
      if (signal?.aborted) return () => {};
      untrack(()=>{requests++;onActivityChange?.(true);});
      let finished = false;
      const finish = () => { if (!finished) { finished = true; signal?.removeEventListener('abort',finish); untrack(()=>{requests--;onActivityChange?.(requests>0 || navigating());}); } };
      if(signal?.aborted)finish();else signal?.addEventListener('abort',finish,{once:true});
      return finish;
    },
    async run<T>(work: () => Promise<T>): Promise<T> {
      const finish = this.begin();
      try { return await work(); } finally { finish(); }
    },
  };
}
export type RequestActivity = ReturnType<typeof createRequestActivity>;
export const provideRequestActivity = (activity: RequestActivity) => setContext(REQUEST_ACTIVITY, activity);
export const useRequestActivity = () => getContext<RequestActivity | undefined>(REQUEST_ACTIVITY);

const DATA_REGION = Symbol('panel-data-region');
export const provideDataRegion = (register: () => () => void) => setContext(DATA_REGION, register);
export const useDataRegion = () => getContext<(() => () => void) | undefined>(DATA_REGION);
