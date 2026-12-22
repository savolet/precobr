// Estados de atuação da rede: state + reach_states (Muffato PR/SP, Oba SP/GO/DF).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  operatingStates,
  chainStatesIn,
  stateOrReachFilter,
  isMultiState,
  explainMissingStates,
  STATES_WITHOUT_PUBLIC_SOURCE,
} from '../src/lib/chainStates.ts';

const muffato = { state: null, reach_states: ['PR', 'SP'] };
const oba = { state: null, reach_states: ['SP', 'DF', 'GO'] };
const zaffari = { state: 'RS', reach_states: ['RS'] };
const nacional = { state: null, reach_states: [] };

test('operatingStates junta state e reach_states sem repetir', () => {
  assert.deepEqual(operatingStates(zaffari), ['RS']);
  assert.deepEqual(operatingStates(muffato), ['PR', 'SP']);
  assert.deepEqual(operatingStates({ state: 'PR', reach_states: ['SP'] }), ['PR', 'SP']);
});

test('rede nacional (sem state nem reach_states) não atua em estado nenhum', () => {
  assert.deepEqual(operatingStates(nacional), []);
  assert.deepEqual(operatingStates({}), []);
  assert.deepEqual(operatingStates({ state: null, reach_states: null }), []);
});

test('chainStatesIn: só os estados selecionados', () => {
  assert.deepEqual(chainStatesIn(muffato, ['PR']), ['PR']);
  assert.deepEqual(chainStatesIn(muffato, ['SP', 'RS', 'PR']), ['SP', 'PR']);
  assert.deepEqual(chainStatesIn(oba, ['GO', 'DF']), ['GO', 'DF']);
  assert.deepEqual(chainStatesIn(zaffari, ['SC']), []);
});

test('stateOrReachFilter monta o filtro do PostgREST', () => {
  assert.equal(stateOrReachFilter(['PR']), 'state.in.(PR),reach_states.ov.{PR}');
  assert.equal(stateOrReachFilter(['PR', 'SP']), 'state.in.(PR,SP),reach_states.ov.{PR,SP}');
});

test('isMultiState', () => {
  assert.equal(isMultiState(muffato), true);
  assert.equal(isMultiState(zaffari), false);
  assert.equal(isMultiState(nacional), false);
});

test('explainMissingStates separa "sem fonte liberada" de "ainda sem rede coletada"', () => {
  const r = explainMissingStates(['PR', 'MG', 'CE', 'RN', 'BA'], ['PR', 'BA']);
  assert.deepEqual(r.noSource, ['CE', 'RN']);
  assert.deepEqual(r.notCollected, ['MG']);
  assert.deepEqual(explainMissingStates(['PR'], ['PR']), { noSource: [], notCollected: [] });
  // BA tem rede coletada (G.Barbosa) e não entra na lista de sem fonte
  assert.ok(!STATES_WITHOUT_PUBLIC_SOURCE.includes('BA'));
});
