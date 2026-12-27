import assert from 'node:assert/strict';
import { resetToSeed } from './fresh-seed.mjs';
import { clearLoginThrottle, dbQuery } from './docker.mjs';
import { Client, createChecks } from './scope-helpers.mjs';

const { test, finish } = createChecks();

clearLoginThrottle();
await resetToSeed();
dbQuery('DELETE FROM webrtc_signals; DELETE FROM webrtc_peers;');

const juan = new Client('es');
let juanCsrf = await juan.loggedIn('juan.perez@alumno.com', 'juan123');
const dev = new Client('es');
let devCsrf = await dev.loggedIn('juan.dev@empresa.com', 'devJuanPass');

let peerA = '';
let peerB = '';
let answerSignalId = 0;

await test('WebRTC: unir a la sala devuelve peer_id, servidores ICE y presencia del equipo', async () => {
  const anon = await new Client('es').api('webrtc_join', { method: 'POST', csrf: 'x'.repeat(64), json: {} });
  assert.equal(anon.status, 403, 'sin sesion: ' + anon.text);

  const a = await juan.api('webrtc_join', { method: 'POST', csrf: juanCsrf, json: {} });
  assert.equal(a.status, 200, a.text);
  assert.equal(a.data.status, 'success');
  peerA = a.data.data.peer_id;
  assert.match(peerA, /^[0-9a-f]{32}$/);
  assert.equal(a.data.data.room, 'equipo');
  assert.ok(Array.isArray(a.data.data.ice_servers) && a.data.data.ice_servers.length >= 1, 'ICE configurado');
  assert.ok(JSON.stringify(a.data.data.ice_servers).includes('stun:'));
  assert.ok(a.data.data.poll_interval_ms >= 500);
  assert.deepEqual(a.data.data.peers, []);

  const b = await dev.api('webrtc_join', { method: 'POST', csrf: devCsrf, json: {} });
  assert.equal(b.status, 200, b.text);
  peerB = b.data.data.peer_id;
  assert.notEqual(peerA, peerB);
  assert.equal(b.data.data.peers.length, 1);
  assert.equal(b.data.data.peers[0].peer_id, peerA);
  assert.equal(b.data.data.peers[0].display_name, 'Juan Pérez');
});

await test('WebRTC: poll entrega presencia y vacia la cola de senales', async () => {
  const pollA = await juan.api('webrtc_poll', { params: { peer_id: peerA } });
  assert.equal(pollA.status, 200, pollA.text);
  assert.equal(pollA.data.data.peers.length, 1);
  assert.equal(pollA.data.data.peers[0].peer_id, peerB);
  assert.deepEqual(pollA.data.data.signals, []);
  assert.equal(pollA.data.data.next_after, 0);

  const offer = await juan.api('webrtc_signal', {
    method: 'POST',
    csrf: juanCsrf,
    json: {
      peer_id: peerA,
      to_peer: peerB,
      kind: 'offer',
      payload: { type: 'offer', sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n' }
    }
  });
  assert.equal(offer.status, 200, offer.text);
  assert.ok(Number.isInteger(offer.data.id) && offer.data.id > 0);

  const selfPoll = await juan.api('webrtc_poll', { params: { peer_id: peerA } });
  assert.deepEqual(selfPoll.data.data.signals, [], 'quien envia no recibe su propia oferta');

  const pollB = await dev.api('webrtc_poll', { params: { peer_id: peerB, after: 0 } });
  assert.equal(pollB.status, 200, pollB.text);
  assert.equal(pollB.data.data.signals.length, 1);
  const sig = pollB.data.data.signals[0];
  assert.equal(sig.from_peer, peerA);
  assert.equal(sig.kind, 'offer');
  assert.equal(sig.payload.type, 'offer');
  assert.ok(sig.payload.sdp.startsWith('v=0'));
  assert.equal(pollB.data.data.next_after, offer.data.id);

  const again = await dev.api('webrtc_poll', { params: { peer_id: peerB, after: pollB.data.data.next_after } });
  assert.deepEqual(again.data.data.signals, [], 'señal ya consumida');

  const answer = await dev.api('webrtc_signal', {
    method: 'POST',
    csrf: devCsrf,
    json: { peer_id: peerB, to_peer: peerA, kind: 'answer', payload: { type: 'answer', sdp: 'v=0' } }
  });
  assert.equal(answer.status, 200, answer.text);
  answerSignalId = answer.data.id;

  const pollA2 = await juan.api('webrtc_poll', { params: { peer_id: peerA } });
  assert.equal(pollA2.data.data.signals.length, 1);
  assert.equal(pollA2.data.data.signals[0].kind, 'answer');
  assert.equal(pollA2.data.data.signals[0].from_peer, peerB);

  const ice = await juan.api('webrtc_signal', {
    method: 'POST',
    csrf: juanCsrf,
    json: { peer_id: peerA, to_peer: peerB, kind: 'ice', payload: { candidate: 'candidate:1 1 udp 1 127.0.0.1 5000 typ host' } }
  });
  assert.equal(ice.status, 200, ice.text);
  const pollB2 = await dev.api('webrtc_poll', { params: { peer_id: peerB, after: answerSignalId }, headers: {} });
  const kinds = pollB2.data.data.signals.map(s => s.kind);
  assert.ok(kinds.includes('ice'), 'candidato ICE entregado: ' + JSON.stringify(kinds));
});

await test('WebRTC: validaciones de senalizacion y pertenencia a la sesion', async () => {
  const badKind = await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: peerB, kind: 'hack', payload: {} }
  });
  assert.equal(badKind.status, 422, badKind.text);

  const badPayload = await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: peerB, kind: 'ice', payload: 'texto' }
  });
  assert.equal(badPayload.status, 422, badPayload.text);

  const badTarget = await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: 'no-es-peer', kind: 'ice', payload: {} }
  });
  assert.equal(badTarget.status, 422, badTarget.text);

  const self = await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: peerA, kind: 'ice', payload: {} }
  });
  assert.equal(self.status, 422, self.text);

  const gone = await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: 'f'.repeat(32), kind: 'ice', payload: {} }
  });
  assert.equal(gone.status, 404, gone.text);

  const big = await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: peerB, kind: 'ice', payload: { blob: 'x'.repeat(33000) } }
  });
  assert.equal(big.status, 422, big.text);

  const spoofSignal = await dev.api('webrtc_signal', {
    method: 'POST', csrf: devCsrf, json: { peer_id: peerA, to_peer: peerB, kind: 'ice', payload: {} }
  });
  assert.equal(spoofSignal.status, 403, spoofSignal.text);

  const spoofPoll = await dev.api('webrtc_poll', { params: { peer_id: peerA } });
  assert.equal(spoofPoll.status, 403, spoofPoll.text);

  const notJoined = await dev.api('webrtc_poll', { params: { peer_id: 'a'.repeat(32) } });
  assert.equal(notJoined.status, 409, notJoined.text);

  const badPeer = await dev.api('webrtc_poll', { params: { peer_id: 'xyz' } });
  assert.equal(badPeer.status, 422, badPeer.text);
});

await test('WebRTC: salir elimina presencia y senales pendientes', async () => {
  await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: peerB, kind: 'ice', payload: { candidate: 'pendiente' } }
  });

  const leaveB = await dev.api('webrtc_leave', { method: 'POST', csrf: devCsrf, json: { peer_id: peerB } });
  assert.equal(leaveB.status, 200, leaveB.text);
  const remaining = dbQuery('SELECT COUNT(*) AS n FROM webrtc_signals;');
  assert.match(remaining, /\n0\n/, 'senales pendientes eliminadas');

  const pollA = await juan.api('webrtc_poll', { params: { peer_id: peerA } });
  assert.equal(pollA.status, 200, pollA.text);
  assert.deepEqual(pollA.data.data.peers, [], 'sin participantes remotos');

  const goneSignal = await juan.api('webrtc_signal', {
    method: 'POST', csrf: juanCsrf, json: { peer_id: peerA, to_peer: peerB, kind: 'ice', payload: {} }
  });
  assert.equal(goneSignal.status, 404, goneSignal.text);

  const pollLeft = await dev.api('webrtc_poll', { params: { peer_id: peerB } });
  assert.equal(pollLeft.status, 409, pollLeft.text);

  const leaveA = await juan.api('webrtc_leave', { method: 'POST', csrf: juanCsrf, json: { peer_id: peerA } });
  assert.equal(leaveA.status, 200, leaveA.text);
  const peers = dbQuery('SELECT COUNT(*) AS n FROM webrtc_peers;');
  assert.match(peers, /\n0\n/, 'sala vacia');
});

await test('WebRTC: la limpieza elimina participantes caducados', async () => {
  const a = await juan.api('webrtc_join', { method: 'POST', csrf: juanCsrf, json: {} });
  const stale = a.data.data.peer_id;
  dbQuery(`UPDATE webrtc_peers SET last_seen = DATE_SUB(NOW(), INTERVAL 10 MINUTE) WHERE peer_id = '${stale}';`);
  const b = await dev.api('webrtc_join', { method: 'POST', csrf: devCsrf, json: {} });
  assert.equal(b.status, 200, b.text);
  assert.deepEqual(b.data.data.peers, [], 'el participante caducado no aparece');
  const left = dbQuery('SELECT COUNT(*) AS n FROM webrtc_peers;');
  assert.match(left, /\n1\n/, 'peer caducado purgado');
  await dev.api('webrtc_leave', { method: 'POST', csrf: devCsrf, json: { peer_id: b.data.data.peer_id } });
});

clearLoginThrottle();
finish();
