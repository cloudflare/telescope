import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  sendTelescopeClientTiming,
  telescopeNavigationTiming,
  telescopeTelemetryRoute,
  telescopeTimingHasConsent,
} from '../(app)/telescope/client-telemetry.ts';

const origin = 'https://telescope.example.test';

function consentFixture(state = 'granted') {
  let snapshot = { state, revision: 1, grantedAt: state === 'granted' ? 10 : null,
    expiresAt: Date.now() + 60_000, persistenceError: false };
  const listeners = new Set();
  return {
    getSnapshot: () => snapshot,
    subscribe(callback) {
      listeners.add(callback);
      callback(snapshot);
      return () => listeners.delete(callback);
    },
    setState(next) {
      snapshot = { ...snapshot, state: next, revision: snapshot.revision + 1,
        grantedAt: next === 'granted' ? 30 : null };
      for (const listener of listeners) listener(snapshot);
    },
    get subscribers() { return listeners.size; },
  };
}

const authorizedTiming = () => ({ route: 'report', navigation: 'client',
  startedAtUnixMs: Math.floor(performance.timeOrigin + 20), durationMs: 20 });

test('maps Telescope pages to fixed telemetry labels and honors request opt-out', () => {
  const route = path => telescopeTelemetryRoute(new URL(path, origin));
  assert.equal(route('/cbt/runs/private-job?token=private-token'), 'progress');
  assert.equal(route('/cbt/results/private-result#private-fragment'), 'report');
  assert.equal(route('/cbt/results/'), 'history');
  assert.equal(route('/cbt/profile'), 'account');
  assert.equal(route('/cbt/run?otel=0'), undefined);
  assert.equal(route('/cbt/login?redirect=private-path'), undefined);
  assert.equal(route('/cbt/verify?token=private-token'), undefined);
  assert.equal(route('/cbt/local-api/jobs/private-job'), undefined);
  assert.equal(route('/preview/cbt/result'), undefined);
});

test('converts monotonic browser timing to bounded milliseconds', () => {
  const timeOrigin = 1_781_234_567_890.2;
  assert.deepEqual(telescopeNavigationTiming('run', 'client', timeOrigin, 10.1, 19.7), {
    route: 'run', navigation: 'client', startedAtUnixMs: 1_781_234_567_900, durationMs: 10,
  });
  assert.equal(telescopeNavigationTiming('run', 'client', timeOrigin, 10, 9), undefined);
  assert.equal(telescopeNavigationTiming('run', 'document', timeOrigin, 0, 120_001), undefined);
  assert.equal(telescopeNavigationTiming('run', 'document', timeOrigin, 0, NaN), undefined);
});

test('posts only timing fields through the same-origin relay and omits the referrer', () => {
  const timing = authorizedTiming();
  let requests = 0;
  sendTelescopeClientTiming({ ...timing, url: 'https://private-target.test/', resultId: 'private-result' }, 1, (url, options) => {
    requests++;
    assert.equal(url, '/cbt/telemetry/client');
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['x-corridora-analytics-consent'], 'granted');
    assert.equal(options.signal.aborted, false);
    assert.deepEqual(JSON.parse(options.body), timing);
    return Promise.reject(new Error('Relay unreachable'));
  }, consentFixture());
  assert.equal(requests, 1);
});

test('pending, denied, stale-revision and pregrant measurements never dispatch', () => {
  let requests = 0;
  const perform = () => { requests++; return Promise.resolve(new Response()); };
  for (const state of ['pending', 'denied']) {
    sendTelescopeClientTiming(authorizedTiming(), 1, perform, consentFixture(state));
  }
  sendTelescopeClientTiming(authorizedTiming(), 0, perform, consentFixture());
  sendTelescopeClientTiming({ ...authorizedTiming(), startedAtUnixMs: Math.floor(performance.timeOrigin) }, 1, perform, consentFixture());
  assert.equal(requests, 0);
  assert.equal(telescopeTimingHasConsent({ ...authorizedTiming(), startedAtUnixMs: 1_010 }, 1,
    consentFixture().getSnapshot(), 1_000), true);
  assert.equal(telescopeTimingHasConsent({ ...authorizedTiming(), startedAtUnixMs: 1_009 }, 1,
    consentFixture().getSnapshot(), 1_000), false);
});

test('withdrawal aborts in-flight relay work and an old timing cannot enter a later grant', async () => {
  const consent = consentFixture();
  let requests = 0;
  let signal;
  let complete;
  sendTelescopeClientTiming(authorizedTiming(), 1, (_url, options) => {
    requests++;
    signal = options.signal;
    return new Promise(resolve => { complete = resolve; });
  }, consent);
  assert.equal(signal.aborted, false);
  consent.setState('denied');
  assert.equal(signal.aborted, true);
  consent.setState('granted');
  sendTelescopeClientTiming(authorizedTiming(), 1, () => {
    requests++;
    return Promise.resolve(new Response());
  }, consent);
  assert.equal(requests, 1);
  complete(new Response());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(consent.subscribers, 0);
});

test('a choice invalidated while subscribing cannot dispatch', () => {
  const consent = consentFixture();
  let requests = 0;
  const subscribing = {
    getSnapshot: consent.getSnapshot,
    subscribe(callback) {
      consent.setState('denied');
      return consent.subscribe(callback);
    },
  };
  sendTelescopeClientTiming(authorizedTiming(), 1, () => {
    requests++;
    return Promise.resolve(new Response());
  }, subscribing);
  assert.equal(requests, 0);
  assert.equal(consent.subscribers, 0);
});
